import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { AlertScanResult, InterventionDto, SupportAlertDto } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import { assessmentStatus } from './assessment.policy';
import { activeStudents } from './communication.policy';
import type { InterventionPlan, SectionSubject, SupportAlert } from './entities';
import type { Repositories } from './repositories';
import { skillScores } from './skills.service';
import { SupportContext, classRefs, dateOnly, isoDay, notFound, people, requireEnrolled, staffClass, visibleClasses } from './support.context';
import type { AlertListDto, InterventionCreateDto, InterventionListDto, InterventionUpdateDto } from './support.dto';
import { dayDiff, localDay } from './support.tables';

/** Thresholds for the rule-based early-support alerts. */
export const ALERT_RULES = { absencesIn14Days: 3, overdueTasks: 2, fallingBelow: 60, fallingDrop: 15, lowAverage: 50, lowSkill: 40, minEvidence: 2 } as const;

/** ISO-8601 week key for a calendar day, e.g. 2026-W49. */
export function isoWeek(day: string) {
  const d = new Date(day + 'T00:00:00Z');
  const weekday = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return `${d.getUTCFullYear()}-W${String(Math.ceil(((+d - yearStart) / 86400000 + 1) / 7)).padStart(2, '0')}`;
}
const mean = (values: number[]) => values.reduce((t, v) => t + v, 0) / values.length;

@Injectable()
export class AlertsService {
  constructor(private ctx: SupportContext) {}

  private async alertDto(r: Repositories, a: SupportAlert, ref: ReturnType<typeof classRefs>, name: ReturnType<typeof people>): Promise<SupportAlertDto> {
    return { id: a.id, schoolId: a.schoolId, sectionSubjectId: a.sectionSubjectId, class: await ref(a.sectionSubjectId), student: await name(a.studentId), kind: a.kind, metric: a.metric, periodKey: a.periodKey, status: a.status, createdAt: a.createdAt.toISOString(), resolvedAt: a.resolvedAt?.toISOString() ?? null };
  }

  /** Candidate alerts for one class from attendance, deadlines and released results. */
  private async detect(r: Repositories, a: SectionSubject, now: Date) {
    const today = localDay(now); const week = isoWeek(today);
    const found: Omit<SupportAlert, 'id' | 'schoolId' | 'status' | 'createdAt' | 'resolvedAt'>[] = [];
    const attendance = (await r.support.list('attendance')).filter(v => v.sectionSubjectId === a.id && v.status === 'ABSENT' && dayDiff(today, isoDay(v.date)) >= 0 && dayDiff(today, isoDay(v.date)) < 14);
    const overdue = (await r.assessments.list()).filter(v => v.sectionSubjectId === a.id && v.dueAt && v.dueAt < now && ['CLOSED', 'GRADING', 'OPEN'].includes(assessmentStatus(v, now)));
    const evidence = (await r.support.list('evidence')).filter(v => v.sectionSubjectId === a.id);
    for (const studentId of await activeStudents(r, a.id)) {
      const base = { sectionSubjectId: a.id, studentId };
      const absences = attendance.filter(v => v.studentId === studentId).length;
      if (absences >= ALERT_RULES.absencesIn14Days) found.push({ ...base, kind: 'REPEATED_ABSENCE', metric: absences, periodKey: week });
      let missing = 0;
      for (const task of overdue) { const s = await r.assessments.studentSubmission(task.id, studentId); if (!s || s.status === 'IN_PROGRESS') missing++; }
      if (missing >= ALERT_RULES.overdueTasks) found.push({ ...base, kind: 'OVERDUE_WORK', metric: missing, periodKey: week });
      const own = evidence.filter(v => v.studentId === studentId);
      const results = own.filter(v => v.skillId === null).sort((x, y) => +x.recordedAt - +y.recordedAt || x.id.localeCompare(y.id)).map(v => v.earned / v.possible * 100);
      if (results.length >= 3) {
        const recent = mean(results.slice(-2)); const before = mean(results.slice(0, -2));
        if (recent < ALERT_RULES.fallingBelow && before - recent >= ALERT_RULES.fallingDrop) found.push({ ...base, kind: 'FALLING_AVERAGE', metric: Math.round(recent * 10) / 10, periodKey: week });
      } else if (results.length >= ALERT_RULES.minEvidence && mean(results) < ALERT_RULES.lowAverage) found.push({ ...base, kind: 'FALLING_AVERAGE', metric: Math.round(mean(results) * 10) / 10, periodKey: week });
      for (const [skillId, s] of skillScores(own)) if (s.count >= ALERT_RULES.minEvidence && s.score < ALERT_RULES.lowSkill) found.push({ ...base, kind: 'LOW_SKILL', metric: s.score, periodKey: 'skill:' + skillId });
    }
    return found;
  }

  /** Raises new alerts for the actor's classes. An alert is raised once per student, kind and period. */
  scan(actor: AuthUser, sectionSubjectId?: string): Promise<AlertScanResult> {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      const now = new Date();
      const years = new Set((await r.academics.list('academicYears')).filter(y => !y.archived).map(y => y.id));
      const sections = new Set((await r.academics.list('sections')).filter(s => years.has(s.academicYearId)).map(s => s.id));
      const classes = (await visibleClasses(r, actor)).filter(a => sections.has(a.sectionId) && (!sectionSubjectId || a.id === sectionSubjectId));
      if (sectionSubjectId && !classes.length) throw notFound();
      const existing = await r.support.list('alerts');
      const created: SupportAlert[] = [];
      for (const a of classes) for (const c of await this.detect(r, a, now)) {
        if (existing.some(e => e.sectionSubjectId === c.sectionSubjectId && e.studentId === c.studentId && e.kind === c.kind && e.periodKey === c.periodKey)) continue;
        created.push(await r.support.create('alerts', { ...c, id: randomUUID(), schoolId: actor.schoolId!, status: 'OPEN', createdAt: now, resolvedAt: null }));
      }
      const ref = classRefs(r); const name = people(r);
      return { created: created.length, alerts: await Promise.all(created.map(v => this.alertDto(r, v, ref, name))) };
    }, true);
  }
  list(actor: AuthUser, q: AlertListDto) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      const classes = new Set((await visibleClasses(r, actor)).map(a => a.id));
      const rows = (await r.support.list('alerts')).filter(v => classes.has(v.sectionSubjectId) && (!q.sectionSubjectId || v.sectionSubjectId === q.sectionSubjectId) && (!q.studentId || v.studentId === q.studentId) && (!q.status || v.status === q.status))
        .sort((x, y) => Number(x.status === 'RESOLVED') - Number(y.status === 'RESOLVED') || +y.createdAt - +x.createdAt);
      const ref = classRefs(r); const name = people(r);
      return Promise.all(rows.map(v => this.alertDto(r, v, ref, name)));
    });
  }
  setStatus(actor: AuthUser, id: string, status: SupportAlert['status']) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      const alert = await r.support.get('alerts', id);
      if (!alert) throw notFound();
      await staffClass(r, actor, alert.sectionSubjectId, true);
      const updated = await r.support.update('alerts', { ...alert, status, resolvedAt: status === 'RESOLVED' ? alert.resolvedAt ?? new Date() : null });
      return this.alertDto(r, updated, classRefs(r), people(r));
    }, true);
  }

  // ---------- Interventions ----------
  private async interventionDto(r: Repositories, v: InterventionPlan): Promise<InterventionDto> {
    const name = people(r);
    return { id: v.id, schoolId: v.schoolId, alertId: v.alertId, sectionSubjectId: v.sectionSubjectId, class: await classRefs(r)(v.sectionSubjectId), student: await name(v.studentId), teacher: await name(v.teacherId), goal: v.goal, actions: v.actions, followUpOn: v.followUpOn ? isoDay(v.followUpOn) : null, status: v.status, createdAt: v.createdAt.toISOString(), updatedAt: v.updatedAt.toISOString() };
  }
  interventions(actor: AuthUser, q: InterventionListDto) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      const classes = new Set((await visibleClasses(r, actor)).map(a => a.id));
      const rows = (await r.support.list('interventions')).filter(v => classes.has(v.sectionSubjectId) && (!q.sectionSubjectId || v.sectionSubjectId === q.sectionSubjectId) && (!q.studentId || v.studentId === q.studentId) && (!q.status || v.status === q.status))
        .sort((x, y) => Number(x.status === 'COMPLETED') - Number(y.status === 'COMPLETED') || +y.updatedAt - +x.updatedAt);
      return Promise.all(rows.map(v => this.interventionDto(r, v)));
    });
  }
  createIntervention(actor: AuthUser, input: InterventionCreateDto) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      await staffClass(r, actor, input.sectionSubjectId, true);
      await requireEnrolled(r, input.sectionSubjectId, input.studentId);
      const alertId = input.alertId ?? null;
      const alert = alertId ? await r.support.get('alerts', alertId) : null;
      if (alertId && (!alert || alert.sectionSubjectId !== input.sectionSubjectId || alert.studentId !== input.studentId)) throw new BadRequestException('The alert must be for this student and class');
      const now = new Date();
      const row = await r.support.create('interventions', { id: randomUUID(), schoolId: actor.schoolId!, alertId, sectionSubjectId: input.sectionSubjectId, studentId: input.studentId, teacherId: actor.sub, goal: input.goal, actions: input.actions, followUpOn: input.followUpOn ? dateOnly(input.followUpOn) : null, status: 'PLANNED', createdAt: now, updatedAt: now });
      if (alert?.status === 'OPEN') await r.support.update('alerts', { ...alert, status: 'ACKNOWLEDGED' });
      return this.interventionDto(r, row);
    }, true);
  }
  updateIntervention(actor: AuthUser, id: string, input: InterventionUpdateDto) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      const old = await r.support.get('interventions', id);
      if (!old) throw notFound();
      await staffClass(r, actor, old.sectionSubjectId, true);
      const row = await r.support.update('interventions', { ...old, goal: input.goal ?? old.goal, actions: input.actions ?? old.actions, followUpOn: input.followUpOn === undefined ? old.followUpOn : input.followUpOn ? dateOnly(input.followUpOn) : null, status: input.status ?? old.status, updatedAt: new Date() });
      return this.interventionDto(r, row);
    }, true);
  }
}
