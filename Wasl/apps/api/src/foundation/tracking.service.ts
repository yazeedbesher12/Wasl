import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ATTENDANCE_STATUSES } from '@wasl/shared';
import type { AttendanceDto, AttendanceSheetDto, AttendanceStatus, AttendanceSummaryDto, ClassProgressDto, LessonProgressDto, PersonRef } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import { activeStudents } from './communication.policy';
import type { AttendanceRecord, Lesson, LessonViewProgress } from './entities';
import type { Repositories } from './repositories';
import { SupportContext, classRefs, dateOnly, isoDay, notFound, people, staffClass, visibleClasses } from './support.context';
import type { AttendanceSaveDto } from './support.dto';
import { localDay } from './support.tables';

export const attendanceDto = (a: AttendanceRecord): AttendanceDto => ({ ...a, date: isoDay(a.date), recordedAt: a.recordedAt.toISOString() });
export const progressDto = (p: LessonViewProgress): LessonProgressDto => ({ id: p.id, lessonId: p.lessonId, studentId: p.studentId, progress: p.progress, completedAt: p.completedAt?.toISOString() ?? null, lastViewedAt: p.lastViewedAt.toISOString() });

/** Published lessons of a class, in unit and lesson order. */
export async function classLessons(r: Repositories, assignmentId: string) {
  const units = (await r.content.listUnits()).filter(u => u.sectionSubjectId === assignmentId).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  const lessons = await r.content.listLessons();
  return units.flatMap(u => lessons.filter(l => l.unitId === u.id && l.status === 'PUBLISHED').sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)));
}

export async function saveLessonProgress(r: Repositories, actor: AuthUser, lesson: Lesson, progress: number) {
  const now = new Date();
  const old = (await r.support.list('progress')).find(row => row.lessonId === lesson.id && row.studentId === actor.sub);
  const value = Math.max(old?.progress ?? 0, progress);
  const completedAt = old?.completedAt ?? (value === 100 ? now : null);
  if (old) return progressDto(await r.support.update('progress', { ...old, progress: value, completedAt, lastViewedAt: now }));
  return progressDto(await r.support.create('progress', { id: randomUUID(), schoolId: lesson.schoolId, lessonId: lesson.id,
    studentId: actor.sub, progress: value, completedAt, lastViewedAt: now }));
}

@Injectable()
export class TrackingService {
  constructor(private ctx: SupportContext) {}

  private async sheet(r: Repositories, assignmentId: string, day: Date): Promise<AttendanceSheetDto> {
    const name = people(r);
    const records = (await r.support.list('attendance')).filter(a => a.sectionSubjectId === assignmentId && +a.date === +day);
    const students = await activeStudents(r, assignmentId);
    const entries = await Promise.all(students.map(async id => ({ student: await name(id), record: records.find(a => a.studentId === id) ?? null })));
    entries.sort((a, b) => a.student.fullName.localeCompare(b.student.fullName));
    return { sectionSubjectId: assignmentId, date: isoDay(day), entries: entries.map(e => ({ student: e.student, record: e.record && attendanceDto(e.record) })) };
  }

  attendanceSheet(actor: AuthUser, assignmentId: string, date: string) {
    const day = dateOnly(date);
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => { await staffClass(r, actor, assignmentId); return this.sheet(r, assignmentId, day); });
  }

  saveAttendance(actor: AuthUser, input: AttendanceSaveDto) {
    const day = dateOnly(input.date);
    if (isoDay(day) > localDay(new Date())) throw new BadRequestException('Attendance cannot be recorded for a future day');
    if (new Set(input.entries.map(e => e.studentId)).size !== input.entries.length) throw new BadRequestException('Each student can appear once');
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      await staffClass(r, actor, input.sectionSubjectId, true);
      const students = new Set(await activeStudents(r, input.sectionSubjectId));
      if (input.entries.some(e => !students.has(e.studentId))) throw notFound();
      const existing = (await r.support.list('attendance')).filter(a => a.sectionSubjectId === input.sectionSubjectId && +a.date === +day);
      const now = new Date();
      for (const e of input.entries) {
        const old = existing.find(a => a.studentId === e.studentId);
        const note = e.note ?? null;
        if (old) { if (old.status !== e.status || old.note !== note) await r.support.update('attendance', { ...old, status: e.status, note, recordedBy: actor.sub, recordedAt: now }); }
        else await r.support.create('attendance', { id: randomUUID(), schoolId: actor.schoolId!, sectionSubjectId: input.sectionSubjectId, studentId: e.studentId, date: day, status: e.status, note, recordedBy: actor.sub, recordedAt: now });
      }
      return this.sheet(r, input.sectionSubjectId, day);
    }, true);
  }

  private async summary(r: Repositories, student: PersonRef): Promise<AttendanceSummaryDto> {
    const ref = classRefs(r);
    const rows = (await r.support.list('attendance')).filter(a => a.studentId === student.id).sort((a, b) => +b.date - +a.date || a.id.localeCompare(b.id));
    const counts = Object.fromEntries(ATTENDANCE_STATUSES.map(s => [s, 0])) as Record<AttendanceStatus, number>;
    for (const a of rows) counts[a.status]++;
    const counted = rows.length - counts.EXCUSED;
    return { student, counts, rate: counted ? Math.round((counts.PRESENT + counts.LATE) / counted * 1000) / 10 : null,
      records: await Promise.all(rows.map(async a => ({ ...attendanceDto(a), class: await ref(a.sectionSubjectId) }))) };
  }
  myAttendance(actor: AuthUser) {
    return this.ctx.run(actor, ['STUDENT'], async r => this.summary(r, await people(r)(actor.sub)));
  }
  childAttendance(actor: AuthUser, studentId: string, schoolId?: string) {
    return this.ctx.child(actor, studentId, schoolId, (r, student) => this.summary(r, student));
  }

  // ---------- Lesson progress ----------
  saveProgress(actor: AuthUser, lessonId: string, progress: number) {
    return this.ctx.run(actor, ['STUDENT'], async r => {
      const lesson = await r.content.getLesson(lessonId);
      const unit = lesson && await r.content.getUnit(lesson.unitId);
      if (!lesson || !unit || lesson.status !== 'PUBLISHED' || !(await visibleClasses(r, actor)).some(a => a.id === unit.sectionSubjectId)) throw notFound();
      if (!(await activeStudents(r, unit.sectionSubjectId)).includes(actor.sub)) throw notFound();
      return saveLessonProgress(r, actor, lesson, progress);
    });
  }
  myProgress(actor: AuthUser) {
    return this.ctx.run(actor, ['STUDENT'], async r => (await r.support.list('progress')).filter(p => p.studentId === actor.sub).map(progressDto));
  }
  classProgress(actor: AuthUser, assignmentId: string): Promise<ClassProgressDto> {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      await staffClass(r, actor, assignmentId);
      const lessons = await classLessons(r, assignmentId);
      const ids = new Set(lessons.map(l => l.id));
      const progress = (await r.support.list('progress')).filter(p => ids.has(p.lessonId));
      const name = people(r);
      const students = await Promise.all((await activeStudents(r, assignmentId)).map(async id => {
        const rows = progress.filter(p => p.studentId === id);
        return { student: await name(id), completed: rows.filter(p => p.completedAt).length, progress: Object.fromEntries(rows.map(p => [p.lessonId, p.progress])) };
      }));
      students.sort((a, b) => a.student.fullName.localeCompare(b.student.fullName));
      return { sectionSubjectId: assignmentId, lessons: lessons.map(l => ({ id: l.id, title: l.title })), students };
    });
  }
}
