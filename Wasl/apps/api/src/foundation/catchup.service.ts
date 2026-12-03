import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { CatchUpItemDto, CatchUpPlanDto, CatchUpPreviewDto, PersonRef } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import { assessmentStatus } from './assessment.policy';
import type { CatchUpItem, CatchUpPlan } from './entities';
import type { Repositories } from './repositories';
import { skillDepths } from './skills.service';
import { SupportContext, classRefs, dateOnly, isoDay, notFound, people, requireEnrolled, staffClass, visibleClasses } from './support.context';
import type { CatchUpCreateDto, CatchUpListDto } from './support.dto';
import { localDay } from './support.tables';
import { classLessons } from './tracking.service';

type Planned = Omit<CatchUpItemDto, 'id' | 'planId' | 'doneAt'>;
const MAX_ITEMS = 60;

@Injectable()
export class CatchUpService {
  constructor(private ctx: SupportContext) {}

  /**
   * Missed work for one student in one class: lessons published during the
   * absence that are not finished, and tasks open during the absence that are
   * not submitted. Foundations first (skill prerequisite depth, via the
   * class's path rules and question tags), then course order. The items are
   * spread evenly over the chosen study days until the deadline.
   */
  private async plan(r: Repositories, input: CatchUpCreateDto): Promise<Planned[]> {
    const from = dateOnly(input.missedFrom); const to = dateOnly(input.missedTo); const deadline = dateOnly(input.deadline);
    if (from > to) throw new BadRequestException('The absence must end on or after it starts');
    const today = localDay(new Date());
    if (isoDay(deadline) <= today) throw new BadRequestException('The deadline must be after today');
    if (to > deadline) throw new BadRequestException('The deadline must be after the absence');
    const inWindow = (d: Date | null) => !!d && isoDay(d) >= isoDay(from) && isoDay(d) <= isoDay(to);

    const progress = (await r.support.list('progress')).filter(p => p.studentId === input.studentId);
    const lessons = (await classLessons(r, input.sectionSubjectId)).filter(l => inWindow(l.publishedAt) && !progress.find(p => p.lessonId === l.id)?.completedAt);
    const tasks = [];
    for (const a of (await r.assessments.list()).filter(v => v.sectionSubjectId === input.sectionSubjectId && v.status !== 'DRAFT')) {
      const opens = a.opensAt ?? a.createdAt;
      const openDuringAbsence = isoDay(opens) <= isoDay(to) && (!a.dueAt || isoDay(a.dueAt) >= isoDay(from));
      if (!openDuringAbsence || ['RESULTS_RELEASED', 'ARCHIVED'].includes(assessmentStatus(a))) continue;
      const submission = await r.assessments.studentSubmission(a.id, input.studentId);
      if (!submission || submission.status === 'IN_PROGRESS') tasks.push(a);
    }

    const prerequisites = await r.support.prerequisites();
    const depth = skillDepths(prerequisites);
    const rules = (await r.support.list('rules')).filter(v => v.sectionSubjectId === input.sectionSubjectId);
    const lessonDepth = (id: string) => Math.min(99, ...rules.filter(v => v.lessonId === id).map(v => depth.get(v.skillId) ?? 0));
    const tags = await r.support.questionSkills();
    const taskDepth = async (id: string) => {
      const questions = new Set((await r.assessments.questions(id)).map(q => q.questionId));
      const skills = tags.filter(t => questions.has(t.questionId)).map(t => depth.get(t.skillId) ?? 0);
      const viaRules = rules.filter(v => v.assessmentId === id).map(v => depth.get(v.skillId) ?? 0);
      return Math.min(99, ...skills, ...viaRules);
    };
    const ordered: (Planned & { rank: number; seq: number })[] = [];
    lessons.forEach((l, seq) => ordered.push({ kind: 'LESSON', lessonId: l.id, assessmentId: null, title: l.title, position: 0, dueOn: '', rank: lessonDepth(l.id), seq }));
    for (const [i, a] of tasks.entries()) ordered.push({ kind: 'ASSESSMENT', lessonId: null, assessmentId: a.id, title: a.title, position: 0, dueOn: '', rank: await taskDepth(a.id), seq: lessons.length + i });
    // Depth 99 means "not linked to a skill": keep it in course order after linked foundations of equal standing.
    ordered.sort((a, b) => (a.rank === 99 ? 0 : a.rank) - (b.rank === 99 ? 0 : b.rank) || a.seq - b.seq);
    if (!ordered.length) throw new ConflictException('Nothing was missed in this period: every lesson is finished and every task is submitted');
    if (ordered.length > MAX_ITEMS) throw new BadRequestException(`The plan would have more than ${MAX_ITEMS} items; choose a shorter absence`);

    const days: string[] = [];
    const start = Math.max(Date.parse(today + 'T00:00:00Z') + 86400000, +to + 86400000);
    for (let t = start; t <= +deadline; t += 86400000) { const d = new Date(t); if (input.studyDays.includes(d.getUTCDay())) days.push(isoDay(d)); }
    if (!days.length) throw new BadRequestException('No study day falls between tomorrow and the deadline');
    return ordered.map((item, i) => ({ kind: item.kind, lessonId: item.lessonId, assessmentId: item.assessmentId, title: item.title, position: i, dueOn: days[Math.floor(i * days.length / ordered.length)] }));
  }

  private async dto(r: Repositories, p: CatchUpPlan, items: CatchUpItem[], student?: PersonRef): Promise<CatchUpPlanDto> {
    const titles = new Map<string, string>();
    for (const item of items) {
      if (item.lessonId) titles.set(item.id, (await r.content.getLesson(item.lessonId))?.title ?? '');
      if (item.assessmentId) titles.set(item.id, (await r.assessments.get(item.assessmentId))?.title ?? '');
    }
    return { id: p.id, schoolId: p.schoolId, sectionSubjectId: p.sectionSubjectId, class: await classRefs(r)(p.sectionSubjectId), student: student ?? await people(r)(p.studentId), createdBy: p.createdBy,
      missedFrom: isoDay(p.missedFrom), missedTo: isoDay(p.missedTo), deadline: isoDay(p.deadline), studyDays: [...p.studyDays].sort(), status: p.status, note: p.note, createdAt: p.createdAt.toISOString(),
      items: items.sort((a, b) => a.position - b.position).map(i => ({ id: i.id, planId: i.planId, kind: i.kind, lessonId: i.lessonId, assessmentId: i.assessmentId, title: titles.get(i.id) ?? '', position: i.position, dueOn: isoDay(i.dueOn), doneAt: i.doneAt?.toISOString() ?? null })) };
  }
  private async plans(r: Repositories, filter: (p: CatchUpPlan) => boolean, student?: PersonRef) {
    const items = await r.support.list('items');
    const rows = (await r.support.list('plans')).filter(filter).sort((a, b) => +b.createdAt - +a.createdAt);
    return Promise.all(rows.map(p => this.dto(r, p, items.filter(i => i.planId === p.id), student)));
  }

  preview(actor: AuthUser, input: CatchUpCreateDto): Promise<CatchUpPreviewDto> {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      await staffClass(r, actor, input.sectionSubjectId, true);
      await requireEnrolled(r, input.sectionSubjectId, input.studentId);
      return { items: await this.plan(r, input) };
    });
  }
  create(actor: AuthUser, input: CatchUpCreateDto) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      await staffClass(r, actor, input.sectionSubjectId, true);
      await requireEnrolled(r, input.sectionSubjectId, input.studentId);
      if ((await r.support.list('plans')).some(p => p.sectionSubjectId === input.sectionSubjectId && p.studentId === input.studentId && p.status === 'ACTIVE')) throw new ConflictException('This student already has an active catch-up plan in this class');
      const planned = await this.plan(r, input);
      const plan = await r.support.create('plans', { id: randomUUID(), schoolId: actor.schoolId!, sectionSubjectId: input.sectionSubjectId, studentId: input.studentId, createdBy: actor.sub, missedFrom: dateOnly(input.missedFrom), missedTo: dateOnly(input.missedTo), deadline: dateOnly(input.deadline), studyDays: [...input.studyDays].sort(), status: 'ACTIVE', note: input.note ?? null, createdAt: new Date() });
      const items: CatchUpItem[] = [];
      for (const item of planned) items.push(await r.support.create('items', { id: randomUUID(), schoolId: plan.schoolId, planId: plan.id, kind: item.kind, lessonId: item.lessonId, assessmentId: item.assessmentId, position: item.position, dueOn: dateOnly(item.dueOn), doneAt: null }));
      return this.dto(r, plan, items);
    }, true);
  }
  list(actor: AuthUser, q: CatchUpListDto) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      const classes = new Set((await visibleClasses(r, actor)).map(a => a.id));
      return this.plans(r, p => classes.has(p.sectionSubjectId) && (!q.sectionSubjectId || p.sectionSubjectId === q.sectionSubjectId) && (!q.studentId || p.studentId === q.studentId) && (!q.status || p.status === q.status));
    });
  }
  mine(actor: AuthUser) { return this.ctx.run(actor, ['STUDENT'], async r => this.plans(r, p => p.studentId === actor.sub && p.status !== 'CANCELLED')); }
  child(actor: AuthUser, studentId: string, schoolId?: string) { return this.ctx.child(actor, studentId, schoolId, (r, student) => this.plans(r, p => p.studentId === studentId && p.status !== 'CANCELLED', student)); }

  setStatus(actor: AuthUser, id: string, status: CatchUpPlan['status']) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      const plan = await r.support.get('plans', id);
      if (!plan) throw notFound();
      await staffClass(r, actor, plan.sectionSubjectId, true);
      const updated = await r.support.update('plans', { ...plan, status });
      return this.dto(r, updated, (await r.support.list('items')).filter(i => i.planId === id));
    }, true);
  }
  /** The student ticks their own items; the class teacher may too. The teacher closes the plan. */
  markItem(actor: AuthUser, planId: string, itemId: string, done: boolean) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER', 'STUDENT'], async r => {
      const plan = await r.support.get('plans', planId);
      if (!plan) throw notFound();
      if (actor.role === 'STUDENT') { if (plan.studentId !== actor.sub) throw notFound(); }
      else await staffClass(r, actor, plan.sectionSubjectId, true);
      if (plan.status !== 'ACTIVE') throw new ConflictException('Only an active plan can be updated');
      const item = await r.support.get('items', itemId);
      if (!item || item.planId !== planId) throw notFound();
      await r.support.update('items', { ...item, doneAt: done ? item.doneAt ?? new Date() : null });
      const items = (await r.support.list('items')).filter(i => i.planId === planId);
      return this.dto(r, plan, items);
    }, true);
  }
}
