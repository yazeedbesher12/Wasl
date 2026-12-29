import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { TeacherVideo, VideoQuestion, VideoSetup, VideoState } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import { Snapshots } from './adaptive.snapshot';
import { activeStudents } from './communication.policy';
import type { VideoPublication } from './entities';
import type { Repositories } from './repositories';
import { SupportContext, notFound, people, requireEnrolled, staffClass } from './support.context';

type Stage = 'question' | 'practice';
type Picked = { option: number; correct: boolean };
type Answer = { version: string; index: number; stage: Stage; option: number };
type Attempt = { answers: { question?: Picked; practice?: Picked }[]; complete: boolean };

function mediaUrl(value: string) {
  const url = URL.parse(value.trim());
  if (!url || url.protocol !== 'https:' || url.username || url.password || !/\.mp4$/i.test(url.pathname))
    throw new BadRequestException('Use a direct HTTPS MP4 link');
  return url.href;
}

function cleanQuestion(q: VideoQuestion): VideoQuestion {
  const prompt = q.prompt.trim();
  const options = q.options.map(o => o.trim());
  if (!prompt || options.some(o => !o) || new Set(options).size !== options.length || q.correct >= options.length)
    throw new BadRequestException('Each question needs distinct options and a valid correct answer');
  return { prompt, options, correct: q.correct };
}

function stats(attempt: Attempt) {
  return {
    answered: attempt.answers.filter(a => a?.question).length,
    correct: attempt.answers.filter(a => a?.question?.correct).length,
  };
}

function state(version: string, setup: VideoSetup, attempt: Attempt): VideoState {
  const base = { version, url: setup.url, ...stats(attempt), complete: attempt.complete, total: setup.checkpoints.length };
  let resumeAt = 0;
  let feedback: VideoState['feedback'];
  for (const [index, checkpoint] of setup.checkpoints.entries()) {
    const a = attempt.answers[index];
    const stage = !a?.question ? 'question' : !a.question.correct && !a.practice ? 'practice' : undefined;
    if (stage) {
      const { prompt, options } = checkpoint[stage];
      return { ...base, resumeAt: stage === 'practice' ? checkpoint.second : resumeAt, feedback,
        point: { index, second: checkpoint.second, stage, question: { prompt, options },
          ...(stage === 'practice' ? { explanation: checkpoint.explanation, clipUrl: checkpoint.clipUrl } : {}) } };
    }
    resumeAt = checkpoint.second;
    feedback = { second: resumeAt, correct: a.practice?.correct ?? !!a.question?.correct, practice: !!a.practice };
  }
  return { ...base, resumeAt, feedback };
}

@Injectable()
export class VideoService {
  constructor(private ctx: SupportContext, private snapshots: Snapshots) {}

  private async lessonClass(r: Repositories, actor: AuthUser, id: string, write = false) {
    const lesson = await r.content.getLesson(id);
    const unit = lesson && await r.content.getUnit(lesson.unitId);
    if (!lesson || !unit) throw notFound();
    if (actor.role === 'TEACHER') await staffClass(r, actor, unit.sectionSubjectId, write);
    else {
      if (lesson.status !== 'PUBLISHED') throw notFound();
      await requireEnrolled(r, unit.sectionSubjectId, actor.sub);
    }
    return unit.sectionSubjectId;
  }

  private async latest(r: Repositories, lessonId: string): Promise<VideoPublication | undefined> {
    return (await r.support.list('videoPublications')).filter(v => v.lessonId === lessonId)
      .sort((a, b) => +b.createdAt - +a.createdAt || b.id.localeCompare(a.id))[0];
  }

  async publish(actor: AuthUser, lessonId: string, input: VideoSetup) {
    const points = [...input.checkpoints].sort((a, b) => a.second - b.second);
    if (new Set(points.map(p => p.second)).size !== points.length) throw new BadRequestException('Checkpoint times must be unique');
    const setup: VideoSetup = { url: mediaUrl(input.url), checkpoints: points.map(p => {
      const explanation = p.explanation.trim();
      if (!explanation) throw new BadRequestException('Add an explanation for each checkpoint');
      return { second: p.second, question: cleanQuestion(p.question), practice: cleanQuestion(p.practice),
        explanation, ...(p.clipUrl?.trim() ? { clipUrl: mediaUrl(p.clipUrl) } : {}) };
    }) };
    return this.ctx.run(actor, ['TEACHER'], async r => {
      const sectionSubjectId = await this.lessonClass(r, actor, lessonId, true);
      const latest = await this.latest(r, lessonId);
      if (latest && JSON.stringify(this.snapshots.openVideo(latest)) === JSON.stringify(setup)) return { version: latest.id };
      const createdAt = new Date(Math.max(Date.now(), latest ? +latest.createdAt + 1 : 0));
      const row = { id: randomUUID(), schoolId: actor.schoolId!, sectionSubjectId, lessonId, createdAt, createdBy: actor.sub };
      await r.support.create('videoPublications', { ...row, sealedSetup: this.snapshots.sealVideo(row, setup) });
      return { version: row.id };
    }, true);
  }

  view(actor: AuthUser, lessonId: string): Promise<TeacherVideo | VideoState | null> {
    return this.ctx.run(actor, ['TEACHER', 'STUDENT'], async r => {
      const classId = await this.lessonClass(r, actor, lessonId);
      const video = await this.latest(r, lessonId);
      if (!video) return actor.role === 'TEACHER' ? { points: [], learners: [] } : null;
      const setup = this.snapshots.openVideo(video);
      const rows = (await r.support.list('videoAttempts')).filter(a => a.videoId === video.id);
      if (actor.role === 'STUDENT') {
        const own = rows.find(a => a.studentId === actor.sub);
        return state(video.id, setup, own ? JSON.parse(own.state) : { answers: [], complete: false });
      }
      const enrolled = new Set(await activeStudents(r, classId));
      const attempts = rows.filter(a => enrolled.has(a.studentId)).map(row => ({ id: row.studentId, result: JSON.parse(row.state) as Attempt }));
      const name = people(r);
      return {
        setup,
        points: setup.checkpoints.map((point, i) => {
          const answers = attempts.map(a => a.result.answers[i]).filter(Boolean);
          return { second: point.second, answered: answers.filter(a => a.question).length, correct: answers.filter(a => a.question?.correct).length,
            practiceAnswered: answers.filter(a => a.practice).length, practiceCorrect: answers.filter(a => a.practice?.correct).length };
        }),
        learners: await Promise.all(attempts.map(async ({ id, result }) =>
          ({ id, name: (await name(id)).fullName, complete: result.complete, ...stats(result) }))),
      };
    });
  }

  private async change(actor: AuthUser, id: string, version: string, apply: (setup: VideoSetup, attempt: Attempt) => void) {
    const run = () => this.ctx.run(actor, ['STUDENT'], async r => {
      const sectionSubjectId = await this.lessonClass(r, actor, id);
      const video = await this.latest(r, id);
      if (!video) throw notFound();
      if (video.id !== version) throw new ConflictException('Reload the current video version');
      const setup = this.snapshots.openVideo(video);
      const row = (await r.support.list('videoAttempts')).find(a => a.videoId === video.id && a.studentId === actor.sub);
      const attempt: Attempt = row ? JSON.parse(row.state) : { answers: [], complete: false };
      const before = JSON.stringify(attempt);
      apply(setup, attempt);
      const next = JSON.stringify(attempt);
      if (row && before !== next) await r.support.update('videoAttempts', { ...row, state: next });
      if (!row) await r.support.create('videoAttempts', { id: randomUUID(), schoolId: video.schoolId,
        sectionSubjectId, videoId: video.id, studentId: actor.sub, state: next });
      return state(video.id, setup, attempt);
    });
    try { return await run(); }
    catch (error) { if (error instanceof ConflictException) return run(); throw error; }
  }

  answer(actor: AuthUser, id: string, a: Answer) {
    return this.change(actor, id, a.version, (setup, attempt) => {
      const prior = attempt.answers[a.index]?.[a.stage];
      if (prior?.option === a.option) return;
      const point = state(a.version, setup, attempt).point;
      if (prior || point?.index !== a.index || point.stage !== a.stage)
        throw new ConflictException('Answer the current checkpoint');
      const question = setup.checkpoints[a.index][a.stage];
      if (a.option >= question.options.length) throw new BadRequestException('Select an available option');
      const answers = attempt.answers[a.index] ??= {};
      answers[a.stage] = { option: a.option, correct: question.correct === a.option };
    });
  }

  finish(actor: AuthUser, id: string, version: string) {
    return this.change(actor, id, version, (setup, attempt) => {
      if (state(version, setup, attempt).point) throw new ConflictException('Complete every checkpoint before finishing the video');
      attempt.complete = true;
    });
  }
}
