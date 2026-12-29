import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type { AdaptiveActivity, AdaptiveHome, AdaptiveProgress, AdaptiveSetup, AdaptiveSkill } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import type { AdaptivePool, AdaptiveSession } from './entities';
import type { Repositories } from './repositories';
import { SupportContext, classRefs, notFound, people, requireEnrolled, staffClass, visibleClasses } from './support.context';
import { activeStudents } from './communication.policy';
import { adaptiveRules, select, summarize, type Pool, type State } from './adaptive.engine';
import { CoachingService } from './coaching.service';
import { allowAssistance } from './coaching.policy';
import { MisconceptionService } from './misconception.service';
import { tagAttempt } from './misconception.policy';
import { loadMisconceptionReviews, serializeAdaptiveState } from './misconception.reviews';
import { pendingReview } from './review.engine';
import { Snapshots } from './adaptive.snapshot';

async function subjectSkills(r: Repositories, subjectId: string): Promise<AdaptiveSkill[]> {
  const edges = await r.support.prerequisites();
  return (await r.support.list('skills')).filter(s => s.subjectId === subjectId).map(({ id, nameAr, nameEn }) => ({
    id, nameAr, nameEn, prerequisiteIds: edges.filter(e => e.skillId === id).map(e => e.prerequisiteId).sort(),
  }));
}

@Injectable()
export class AdaptiveService {

  private readonly rules: ReturnType<typeof adaptiveRules>;
  constructor(private ctx: SupportContext, config: ConfigService, private snapshots: Snapshots, private coaching: CoachingService, private misconceptions: MisconceptionService) {
    const setting = (name: string) => config.get(name) === undefined ? undefined : Number(config.get(name));
    this.rules = adaptiveRules(setting('WASL_ADAPTIVE_MINIMUM'), setting('WASL_ADAPTIVE_MASTERY'), setting('WASL_ADAPTIVE_FOUNDATION'));
  }

  private banks(actor: AuthUser) {
    return this.ctx.staff(actor, false, async r => {
      const banks = (await r.questions.listBanks()).filter(b => b.ownerId === actor.sub);
      const tags = await r.support.questionSkills();
      const questions = (await r.questions.listQuestions()).filter(q =>
        ['MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(q.type) && q.options.length >= 2 &&
        q.options.filter(o => o.isCorrect).length === 1);
      return banks.map(b => ({ ...b, questions: questions.filter(q => q.questionBankId === b.id)
        .map(q => ({ ...q, skillIds: tags.filter(t => t.questionId === q.id).map(t => t.skillId).sort() })) }));
    });
  }

  async publish(actor: AuthUser, dto: AdaptiveSetup) {
    const bank = (await this.banks(actor)).find(b => b.id === dto.bankId);
    if (!bank) throw notFound();
    return this.ctx.run(actor, ['TEACHER'], async r => {
      const cls = await staffClass(r, actor, dto.sectionSubjectId, true);
      const unit = await r.content.getUnit(dto.unitId);
      if (bank.subjectId !== cls.subjectId || unit?.sectionSubjectId !== cls.id) throw notFound();
      const all = await subjectSkills(r, cls.subjectId);
      const skills: AdaptiveSkill[] = [];
      const visited = new Set<string>();
      const visit = (id: string) => {
        if (visited.has(id)) return;
        visited.add(id);
        const skill = all.find(s => s.id === id);
        if (!skill) throw notFound();
        skill.prerequisiteIds.forEach(visit);
        skills.push(skill);
      };
      dto.targetIds.forEach(visit);
      const items = dto.items.map(item => {
        const q = bank.questions.find(q => q.id === item.id);
        if (!q || !visited.has(item.skillId) || (q.skillIds.length && !q.skillIds.includes(item.skillId)))
          throw new BadRequestException('Approve a matching skill for every question');
        const options = q.options.map(({ id, text }) => ({ id, text })).sort((a, b) => a.id.localeCompare(b.id));
        const tags = item.misconceptionTags ?? [];
        if (tags.some(t => !options.some(o => o.id === t.optionId) || t.optionId === q.options.find(o => o.isCorrect)!.id ||
          !dto.misconceptions?.some(m => m.id === t.misconceptionId && m.skillId === item.skillId)))
          throw new BadRequestException('Map only incorrect options to a pattern for the question skill');
        return { misconceptionTags: tags, id: q.id, text: q.text, options, skillId: item.skillId, difficulty: item.difficulty,
          key: q.options.find(o => o.isCorrect)!.id, hint: dto.mode === 'PRACTICE' ? item.hint?.trim() : undefined };
      });
      const definitions = dto.misconceptions ?? [];
      const published = (await r.content.listLessons()).filter(l => l.status === 'PUBLISHED');
      const units = (await r.content.listUnits()).filter(u => u.sectionSubjectId === cls.id);
      for (const m of definitions) {
        const mapped = items.filter(i => i.misconceptionTags.some(t => t.misconceptionId === m.id));
        const prompts = new Set(mapped.map(i => i.text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')));
        if (!visited.has(m.skillId) || !m.nameAr.trim() || !m.nameEn.trim() || prompts.size < 2 ||
            m.lessonIds.some(id => !published.some(l => l.id === id && units.some(u => u.id === l.unitId))))
          throw new BadRequestException('Each pattern needs a selected skill, bilingual names, two distinct mapped questions, and authorized published lessons');
      }
      const row = { id: randomUUID(), schoolId: cls.schoolId, sectionSubjectId: cls.id, createdBy: actor.sub,
        unitId: unit.id, title: unit.title, mode: dto.mode, limit: dto.limit };
      const snapshot = this.snapshots.seal(row, { skills, targets: dto.targetIds, items, rules: this.rules, misconceptions: definitions });
      await r.support.create('adaptivePools', { ...row, snapshot });
      return { id: row.id };
    }, true);
  }

  async home(actor: AuthUser): Promise<AdaptiveHome> {
    const banks = actor.role === 'TEACHER' ? await this.banks(actor) : undefined;
    return this.ctx.run(actor, ['TEACHER', 'STUDENT'], async r => {
      const activities = await this.activities(r, actor);
      if (!banks) return { activities };
      const refs = classRefs(r);
      const units = await r.content.listUnits();
      const lessons = (await r.content.listLessons()).filter(l => l.status === 'PUBLISHED');
      const catalog = await Promise.all((await visibleClasses(r, actor)).map(async c => {
        const ref = await refs(c.id);
        return { id: c.id, section: ref.sectionName, nameEn: ref.subjectNameEn, nameAr: ref.subjectNameAr,
          units: units.filter(u => u.sectionSubjectId === c.id).map(({ id, title }) => ({ id, title })),
          skills: await subjectSkills(r, c.subjectId),
          lessons: lessons.filter(l => units.some(u => u.id === l.unitId && u.sectionSubjectId === c.id)).map(({id, title}) => ({id, title})),
          banks: banks.filter(b => b.subjectId === c.subjectId).map(b => ({ id: b.id, name: b.name,
            questions: b.questions.map(({ id, text, skillIds, options }) => ({ id, text, skillIds, options: options.map(({id, text, isCorrect}) => ({id, text, isCorrect})) })) })) };
      }));
      return { catalog, activities };
    });
  }

  child(actor: AuthUser, child: string, school: string) {
    return this.ctx.child(actor, child, school, async r => ({
      activities: await this.activities(r, { role: 'STUDENT', sub: child }, true),
    }));
  }

  private async activities(r: Repositories, who: Pick<AuthUser, 'role' | 'sub'>, parent = false) {
    const classes = await visibleClasses(r, who);
    const sessions = await r.support.list('adaptiveSessions');
    const pools = await r.support.list('adaptivePools');
    const result: AdaptiveActivity[] = [];
    const teacher = who.role === 'TEACHER';
    for (const row of pools) {
      if (!classes.some(c => c.id === row.sectionSubjectId)) continue;
      const enrolled = await activeStudents(r, row.sectionSubjectId);
      if (!teacher && !enrolled.includes(who.sub)) continue;
      const progress: AdaptiveProgress[] = [];
      for (const session of sessions.filter(s => s.poolId === row.id && enrolled.includes(s.studentId) && (teacher || s.studentId === who.sub))) {
        const view = await this.view(r, row, session, !teacher && !parent, teacher);
        if (!parent || view.report) progress.push(view);
      }
      if (!parent || progress.length) result.push({ id: row.id, title: row.title, mode: row.mode, limit: row.limit, progress });
    }
    return result;
  }

  private async view(r: Repositories, row: AdaptivePool, session: AdaptiveSession, own: boolean, teacher = false): Promise<AdaptiveProgress> {
    const state: State = JSON.parse(session.state);
    const pool = this.snapshots.open(row);
    await loadMisconceptionReviews(r, session.id, state);
    const answered = state.answers.length;
    const student = (await people(r)(session.studentId)).fullName;
    const support = await this.coaching.describe({ r, row, session, pool, state }, own);
    if (!own || !support.assistancePaused) {
      const summary = await this.misconceptions.describe(r, row, session, pool, state, teacher, own);
      if (summary) {
        if (own) for (const f of summary.findings) if (f.canConfirm) f.noFresh = !await this.coaching.hasConfirmation({ r, row, session, pool, state }, f.id);
        Object.assign(support, { misconceptions: summary });
      }
    }
    if (state.current) {
      const q = pool.items.find(i => i.id === state.current)!;
      const canHelp = !support.assistancePaused && row.mode === 'PRACTICE' && !!q.hint;
      return { student, answered, stop: null, ...support, ...(own && !state.coach?.pending ? { current: {
        id: q.id, text: q.text, options: q.options, canHelp,
        ...((state.teacherHint ?? state.helped) && canHelp ? { hint: q.hint } : {}),
      } } : {}) };
    }
    const rules = (await r.support.list('rules')).filter(p => p.active && p.sectionSubjectId === row.sectionSubjectId);
    const units = (await r.content.listUnits()).filter(u => u.sectionSubjectId === row.sectionSubjectId);
    const published = (await r.content.listLessons()).filter(l => l.status === 'PUBLISHED' && units.some(u => u.id === l.unitId));
    const report = pool.skills.map(skill => {
      const linked = published.filter(l => rules.some(p => p.skillId === skill.id && p.lessonId === l.id));
      const lessons = support.assistancePaused ? [] : (linked.length ? linked : published.filter(l => l.unitId === row.unitId)).map(({ id, title }) => ({ id, title }));
      return { skill, target: pool.targets.includes(skill.id), ...summarize(pool, state, skill.id), lessons };
    });
    return { student, answered, ...support, stop: answered >= row.limit ? 'limit' : 'exhausted', report };
  }

  private async initial(r: Repositories, row: AdaptivePool, pool: Pool, studentId: string): Promise<State> {
    const state: State = { prior: {}, current: null, answers: [], helped: false };
    for (const e of await r.support.list('evidence')) {
      if (e.studentId === studentId && e.sectionSubjectId === row.sectionSubjectId && e.skillId && e.possible > 0)
        (state.prior[e.skillId] ??= []).push(e.earned / e.possible);
    }
    // Only completed runs from the same mode influence the opening difficulty.
    const ids = new Set((await r.support.list('adaptivePools')).filter(p => p.sectionSubjectId === row.sectionSubjectId && p.mode === row.mode).map(p => p.id));
    for (const s of await r.support.list('adaptiveSessions')) {
      if (s.studentId !== studentId || s.sectionSubjectId !== row.sectionSubjectId) continue;
      const previous: State = JSON.parse(s.state);
      if (row.mode === 'PRACTICE' && !previous.current && !ids.has(s.poolId)) {
        const context = state.diagnosticContext ??= {};
        for (const a of previous.answers) (context[a.skillId] ??= []).push(a.correct ? 1 : 0);
      }
      const attempts = !previous.current && ids.has(s.poolId) ? [...previous.answers] : [];
      if (row.mode === 'PRACTICE') attempts.push(...(previous.coach?.checks ?? []));
      for (const a of attempts)
        (state.prior[a.skillId] ??= []).push(a.correct ? (a.helped ? 0.5 : 1) : 0);
    }
    state.current = select(pool, state, row.limit);
    return state;
  }

  async step(actor: AuthUser, id: string, questionId?: string, optionId?: string): Promise<AdaptiveProgress> {
    const run = () => this.ctx.run(actor, ['STUDENT'], async r => {
      const row = await r.support.get('adaptivePools', id);
      if (!row) throw notFound();
      await requireEnrolled(r, row.sectionSubjectId, actor.sub);
      if (await pendingReview(r, actor.sub, row.sectionSubjectId)) throw new ConflictException('Finish your review session before continuing this activity');
      const pool = this.snapshots.open(row);
      const session = (await r.support.list('adaptiveSessions')).find(s => s.poolId === id && s.studentId === actor.sub);
      if (!session) {
        if (questionId) throw notFound();
        const state = await this.initial(r, row, pool, actor.sub);
        const created = await r.support.create('adaptiveSessions', { id: randomUUID(), schoolId: row.schoolId,
          sectionSubjectId: row.sectionSubjectId, poolId: id, studentId: actor.sub, state: serializeAdaptiveState(state) });
        return this.view(r, row, created, true);
      }
      if (!questionId) return this.view(r, row, session, true);
      const state: State = JSON.parse(session.state);
      await loadMisconceptionReviews(r, session.id, state);
      const previous = state.answers.find(a => a.id === questionId);
      if (previous && previous.optionId === optionId) return this.view(r, row, session, true);
      if (state.coach?.pending || questionId !== state.current) throw new ConflictException('Refresh to continue with the current question');
      const q = pool.items.find(i => i.id === questionId)!;
      if (!optionId) {
        if (row.mode !== 'PRACTICE' || !q.hint) throw new BadRequestException('No help available');
        await allowAssistance(r, actor.sub);
        if (!(state.teacherHint ?? state.helped)) {
          const record = state.coach ??= { events: [], checks: [], requests: 0 };
          record.events.push({ skillId: q.skillId, level: 'hint' });
        }
        state.teacherHint = true;
        state.helped = true;
      } else {
        if (!q.options.some(o => o.id === optionId)) throw new BadRequestException('Select one of the current options');
        // Pin legacy checks before appending a newer observation.
        for (const check of state.coach?.checks ?? []) check.afterAnswers ??= state.answers.length;
        state.answers.push({ misconceptionId: tagAttempt(q, optionId), id: q.id, skillId: q.skillId, correct: q.key === optionId, optionId, helped: state.helped });
        if (state.coach) { delete state.coach.last; state.coach.requests = 0; }
        state.teacherHint = false;
        state.helped = false;
        state.current = select(pool, state, row.limit);
      }
      const saved = await r.support.update('adaptiveSessions', { ...session, state: serializeAdaptiveState(state) });
      return this.view(r, row, saved, true);
    });
    try { return await run(); }
    catch (error) {
      // Two simultaneous starts can hit the unique pool/student constraint.
      if (!questionId && error instanceof ConflictException) return run();
      throw error;
    }
  }
}
