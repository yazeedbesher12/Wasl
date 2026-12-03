import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { ScheduleCheckDto, TimetableEntryDto, TimetableSlotDto } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import type { TimetableSlot } from './entities';
import type { Repositories } from './repositories';
import { SupportContext, classRefs, dateOnly, isoDay, notFound, staffClass, visibleClasses } from './support.context';
import type { TimetableCreateDto, TimetableUpdateDto } from './support.dto';

const slotDto = (s: TimetableSlot): TimetableSlotDto => ({ ...s, createdAt: s.createdAt.toISOString() });
const overlaps = (a: Pick<TimetableSlot, 'weekday' | 'startsAt' | 'endsAt'>, b: Pick<TimetableSlot, 'weekday' | 'startsAt' | 'endsAt'>) =>
  a.weekday === b.weekday && a.startsAt < b.endsAt && b.startsAt < a.endsAt;

@Injectable()
export class ScheduleService {
  constructor(private ctx: SupportContext) {}

  private async entries(r: Repositories, classIds: Set<string>): Promise<TimetableEntryDto[]> {
    const ref = classRefs(r);
    const rows = (await r.support.list('timetable')).filter(s => classIds.has(s.sectionSubjectId))
      .sort((a, b) => a.weekday - b.weekday || a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
    return Promise.all(rows.map(async s => ({ slot: slotDto(s), class: await ref(s.sectionSubjectId) })));
  }

  list(actor: AuthUser, sectionSubjectId?: string) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER', 'STUDENT'], async r => {
      const ids = new Set((await visibleClasses(r, actor)).map(a => a.id).filter(id => !sectionSubjectId || id === sectionSubjectId));
      return this.entries(r, ids);
    });
  }

  child(actor: AuthUser, studentId: string, schoolId?: string) {
    return this.ctx.child(actor, studentId, schoolId, async r => this.entries(r, new Set((await visibleClasses(r, { sub: studentId, role: 'STUDENT' })).map(a => a.id))));
  }

  /** A section and a teacher can each be in only one place at a time. */
  private async checkClashes(r: Repositories, next: TimetableSlot) {
    if (next.startsAt >= next.endsAt) throw new BadRequestException('The period must end after it starts');
    const assignment = await r.academics.get('sectionSubjects', next.sectionSubjectId);
    if (!assignment) throw notFound();
    const classes = await r.academics.list('sectionSubjects');
    for (const other of await r.support.list('timetable')) {
      if (other.id === next.id || !overlaps(other, next)) continue;
      const peer = classes.find(a => a.id === other.sectionSubjectId);
      if (!peer) continue;
      if (peer.sectionId === assignment.sectionId) throw new ConflictException('This section already has a class in that period');
      if (assignment.teacherId && peer.teacherId === assignment.teacherId) throw new ConflictException('The teacher already has a class in that period');
    }
  }

  create(actor: AuthUser, input: TimetableCreateDto) {
    return this.ctx.academic(actor, async r => {
      await staffClass(r, actor, input.sectionSubjectId, true);
      const row: TimetableSlot = { id: randomUUID(), schoolId: actor.schoolId!, sectionSubjectId: input.sectionSubjectId, weekday: input.weekday, startsAt: input.startsAt, endsAt: input.endsAt, room: input.room ?? null, createdAt: new Date() };
      await this.checkClashes(r, row);
      return slotDto(await r.support.create('timetable', row));
    });
  }

  update(actor: AuthUser, id: string, input: TimetableUpdateDto) {
    return this.ctx.academic(actor, async r => {
      const old = await r.support.get('timetable', id);
      if (!old) throw notFound();
      await staffClass(r, actor, old.sectionSubjectId, true);
      const row: TimetableSlot = { ...old, weekday: input.weekday ?? old.weekday, startsAt: input.startsAt ?? old.startsAt, endsAt: input.endsAt ?? old.endsAt, room: input.room === undefined ? old.room : input.room };
      await this.checkClashes(r, row);
      return slotDto(await r.support.update('timetable', row));
    });
  }

  remove(actor: AuthUser, id: string) {
    return this.ctx.academic(actor, async r => {
      const old = await r.support.get('timetable', id);
      if (!old) throw notFound();
      await staffClass(r, actor, old.sectionSubjectId, true);
      await r.support.remove('timetable', id);
    });
  }

  /** Warn a teacher before a section gets too many deadlines close together. */
  scheduleCheck(actor: AuthUser, sectionSubjectId: string, date: string): Promise<ScheduleCheckDto> {
    const day = isoDay(dateOnly(date));
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      await staffClass(r, actor, sectionSubjectId);
      const { sameDay, sameWeek } = await r.support.sectionLoad(sectionSubjectId, day);
      return { date: day, sameDay, sameWeek, warning: sameDay >= 2 || sameWeek >= 3 };
    });
  }
}
