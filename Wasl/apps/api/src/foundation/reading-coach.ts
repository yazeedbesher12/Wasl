import { BadRequestException, Body, ConflictException, Controller, Get, Injectable, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { IsString, IsUUID, MaxLength } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { alignReading, englishWords, type ReadingAttempt, type ReadingCoachView } from '@wasl/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { activeStudents } from './communication.policy';
import { supportLesson } from './lesson-access';
import type { Repositories } from './repositories';
import { people, SupportContext } from './support.context';

class Passage { @IsString() @MaxLength(2400) text: string }
class Submit {
  @IsUUID() passageId: string;
  @IsUUID() attemptId: string;
  @IsString() @MaxLength(3600) transcript: string;
}

@Injectable()
export class ReadingCoachService {
  constructor(private ctx: SupportContext) {}

  private async current(r: Repositories, lessonId: string) {
    return (await r.support.list('readingPassages')).filter(p => p.lessonId === lessonId)
      .sort((a, b) => +b.createdAt - +a.createdAt || b.id.localeCompare(a.id))[0];
  }

  publish(actor: AuthUser, lessonId: string, input: string) {
    const text = input.trim();
    const count = englishWords(text).length;
    if (count < 3 || count > 250 || /[^\p{Script=Latin}\p{P}\p{Z}\s]/u.test(text))
      throw new BadRequestException('Use an English passage of 3 to 250 words. Spell out numbers.');
    return this.ctx.run(actor, ['TEACHER'], async r => {
      const { unit, lesson } = await supportLesson(r, actor, lessonId, true);
      const prev = await this.current(r, lessonId);
      if (prev?.text === text) return { id: prev.id, text };
      const createdAt = new Date(Math.max(Date.now(), prev ? +prev.createdAt + 1 : 0));
      const row = await r.support.create('readingPassages', { id: randomUUID(), schoolId: lesson.schoolId,
        sectionSubjectId: unit.sectionSubjectId, lessonId, text, createdBy: actor.sub, createdAt });
      return { id: row.id, text };
    }, true);
  }

  view(actor: AuthUser, lessonId: string): Promise<ReadingCoachView> {
    return this.ctx.run(actor, ['TEACHER', 'STUDENT'], async r => {
      const { unit } = await supportLesson(r, actor, lessonId);
      const row = await this.current(r, lessonId);
      if (!row) return { passage: null, attempts: [] };
      const passage = { id: row.id, text: row.text };
      const records = (await r.support.list('readingAttempts')).filter(a => a.passageId === row.id)
        .sort((a, b) => +b.createdAt - +a.createdAt || b.id.localeCompare(a.id));
      const dto = (a: (typeof records)[number]): ReadingAttempt =>
        ({ ...JSON.parse(a.report), id: a.id, date: a.createdAt.toISOString() });
      if (actor.role === 'STUDENT') return { passage, attemptId: randomUUID(), attempts: records.filter(a => a.studentId === actor.sub).slice(0, 20).map(dto) };
      const enrolled = new Set(await activeStudents(r, unit.sectionSubjectId));
      const names = people(r);
      const learners: NonNullable<ReadingCoachView['learners']> = [];
      for (const attempt of records) if (enrolled.delete(attempt.studentId)) {
        learners.push({ id: attempt.studentId, name: (await names(attempt.studentId)).fullName, attempt: dto(attempt) });
      }
      return { passage, attempts: [], learners };
    });
  }

  submit(actor: AuthUser, lessonId: string, input: Submit) {
    const heard = englishWords(input.transcript);
    if (!heard.length || heard.length > 400) throw new BadRequestException('Read the passage aloud and submit a recognized result');
    const work = () => this.ctx.run(actor, ['STUDENT'], async r => {
      const { unit, lesson } = await supportLesson(r, actor, lessonId);
      const p = await this.current(r, lessonId);
      if (!p || p.id !== input.passageId) throw new ConflictException('Reload the current reading passage');
      const existing = await r.support.get('readingAttempts', input.attemptId);
      if (existing) {
        if (existing.studentId !== actor.sub || existing.passageId !== p.id) throw new ConflictException('Attempt is already in use');
        return { ...JSON.parse(existing.report), id: existing.id, date: existing.createdAt.toISOString() } as ReadingAttempt;
      }
      const report = alignReading(englishWords(p.text), heard);
      const createdAt = new Date();
      await r.support.create('readingAttempts', { id: input.attemptId, schoolId: lesson.schoolId, sectionSubjectId: unit.sectionSubjectId,
        passageId: p.id, studentId: actor.sub, report: JSON.stringify(report), createdAt });
      return { ...report, id: input.attemptId, date: createdAt.toISOString() };
    });
    return work().catch(error => { if (error instanceof ConflictException) return work(); throw error; });
  }
}

@Controller('lessons/:id/reading-coach')
export class ReadingCoachController {
  constructor(private service: ReadingCoachService) {}
  @Get() @Roles('TEACHER', 'STUDENT')
  view(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.service.view(u, id); }
  @Post() @Roles('TEACHER')
  publish(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: Passage) { return this.service.publish(u, id, body.text); }
  @Post('attempts') @Roles('STUDENT')
  submit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: Submit) { return this.service.submit(u, id, body); }
}
