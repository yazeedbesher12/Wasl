import { BadRequestException, Body, ConflictException, Controller, Get, Injectable, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsObject, IsUUID, ValidateNested } from 'class-validator';
import { randomUUID } from 'node:crypto';
import type { OfflineAnswer, OfflinePack, OfflineResult } from '@wasl/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { Snapshots } from './adaptive.snapshot';
import { supportLesson } from './lesson-access';
import type { Repositories } from './repositories';
import { notFound, SupportContext } from './support.context';
import { saveLessonProgress } from './tracking.service';

const MAX_ITEMS = 8;
type Work = { read: boolean; answers: OfflineAnswer[] };
class Pick implements OfflineAnswer {
  @IsUUID() questionId: string;
  @IsUUID() optionId: string;
  @IsBoolean() helped: boolean;
}
class Sync implements Work {
  @IsBoolean() read: boolean;
  @IsArray() @ArrayMaxSize(MAX_ITEMS) @ArrayUnique((a: Pick) => a?.questionId)
  @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => Pick) answers: Pick[];
}

@Injectable()
export class OfflinePacksService {
  constructor(private ctx: SupportContext, private snapshots: Snapshots) {}

  private async sources(r: Repositories, actor: AuthUser, lessonId: string) {
    const { lesson, unit } = await supportLesson(r, actor, lessonId);
    const pools = (await r.support.list('adaptivePools')).filter(p =>
      p.mode === 'PRACTICE' && p.unitId === unit.id && p.sectionSubjectId === unit.sectionSubjectId);
    return { lesson, unit, pools };
  }

  available(actor: AuthUser, lessonId: string) {
    return this.ctx.run(actor, ['STUDENT'], async r => ({ available: (await this.sources(r, actor, lessonId)).pools.length > 0 }));
  }

  download(actor: AuthUser, lessonId: string): Promise<OfflinePack> {
    const run = () => this.ctx.run(actor, ['STUDENT'], async r => {
      const { lesson, unit, pools } = await this.sources(r, actor, lessonId);
      const candidates = pools.map(row => ({ row, items: this.snapshots.open(row).items }))
        .sort((a, b) => b.items.length - a.items.length || a.row.id.localeCompare(b.row.id));
      const source = candidates.find(p => p.items.length);
      if (!source) throw notFound();
      const existing = (await r.support.list('offlinePacks')).find(p =>
        p.lessonId === lessonId && p.poolId === source.row.id && p.studentId === actor.sub);
      const id = existing?.id ?? randomUUID();
      if (!existing) await r.support.create('offlinePacks', { id, schoolId: lesson.schoolId, sectionSubjectId: unit.sectionSubjectId,
        lessonId, poolId: source.row.id, studentId: actor.sub, state: JSON.stringify({ read: false, answers: [] }) });
      const items = source.items.slice(0, MAX_ITEMS);
      const saved: Work | undefined = existing && JSON.parse(existing.state);
      return {
        id, schoolId: lesson.schoolId, studentId: actor.sub, lessonId, title: lesson.title, body: lesson.body ?? '',
        items: items.map(({ id, text, options, hint }) => ({ id, text, options, hint })),
        ...(saved && (saved.read || saved.answers.length) ? { progress: { answers: saved.answers, result: {
          read: saved.read, answered: saved.answers.length, total: items.length,
          correct: saved.answers.filter(a => items.some(item => item.id === a.questionId && item.key === a.optionId)).length,
        } } } : {}),
      };
    });
    return run().catch(error => { if (error instanceof ConflictException) return run(); throw error; });
  }

  sync(actor: AuthUser, id: string, input: Work): Promise<OfflineResult> {
    return this.ctx.run(actor, ['STUDENT'], async r => {
      const pack = await r.support.get('offlinePacks', id);
      if (!pack || pack.studentId !== actor.sub) throw notFound();
      const { lesson, pools } = await this.sources(r, actor, pack.lessonId);
      const pool = pools.find(p => p.id === pack.poolId);
      if (!pool) throw notFound();
      const items = this.snapshots.open(pool).items.slice(0, MAX_ITEMS);
      const byId = new Map(items.map(item => [item.id, item]));
      const old: Work = JSON.parse(pack.state);
      const answers = new Map(old.answers.map(answer => [answer.questionId, answer]));
      for (const answer of input.answers) {
        const item = byId.get(answer.questionId);
        if (!item || !item.options.some(o => o.id === answer.optionId) || answer.helped && !item.hint)
          throw new BadRequestException('Answer does not match the downloaded practice');
        const previous = answers.get(answer.questionId);
        if (previous && (previous.optionId !== answer.optionId || previous.helped !== answer.helped))
          throw new ConflictException('This question was already synced with a different answer');
        answers.set(answer.questionId, answer);
      }
      const read = old.read || input.read;
      if (read && !old.read) await saveLessonProgress(r, actor, lesson, 100);
      if (read !== old.read || answers.size !== old.answers.length) {
        await r.support.update('offlinePacks', { ...pack, state: JSON.stringify({ read, answers: [...answers.values()] }) });
      }
      return { read, answered: answers.size, correct: [...answers.values()].filter(a => byId.get(a.questionId)?.key === a.optionId).length, total: items.length };
    });
  }
}

@Controller()
@Roles('STUDENT')
export class OfflinePacksController {
  constructor(private service: OfflinePacksService) {}
  @Get('lessons/:id/offline-pack')
  preview(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.service.available(u, id); }
  @Post('lessons/:id/offline-pack')
  download(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.service.download(u, id); }
  @Post('offline-packs/:id/sync')
  sync(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: Sync) { return this.service.sync(u, id, body); }
}
