import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { ReviewHome, ReviewLearner } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import { Snapshots } from './adaptive.snapshot';
import { summarize, type State } from './adaptive.engine';
import { assistancePaused, verificationPending } from './coaching.policy';
import type { Repositories } from './repositories';
import { activeStudents } from './communication.policy';
import { SupportContext, classRefs, notFound, people, requireEnrolled, visibleClasses } from './support.context';
import { localDay } from './support.tables';
import { normalizePrompt } from './misconception.policy';
import { reschedule, type ReviewData, type ReviewItem } from './review.engine';

@Injectable()
export class ReviewService {
  constructor(private ctx: SupportContext, private snapshots: Snapshots) {}
  private today() { return localDay(new Date()); }
  private async context(r: Repositories, classId: string, studentId: string, today = this.today()) {
    const cls = await r.academics.get('sectionSubjects', classId);
    const section = cls && await r.academics.get('sections', cls.sectionId);
    const year = section && await r.academics.get('academicYears', section.academicYearId);
    if (!cls || !year || year.archived) throw notFound();
    await requireEnrolled(r, classId, studentId);
    const skills = (await r.support.list('skills')).filter(s => s.subjectId === cls.subjectId);
    const pools = (await r.support.list('adaptivePools')).filter(p => p.sectionSubjectId === classId);
    const opened = pools.map(row => ({ row, pool: this.snapshots.open(row) }));
    const row = (await r.support.list('reviewStates')).find(s => s.sectionSubjectId === classId && s.studentId === studentId);
    const state: ReviewData = row ? JSON.parse(row.state) : { skills: {}, used: [] };
    const eligible = new Set<string>();
    for (const e of await r.support.list('evidence')) if (e.studentId === studentId && e.sectionSubjectId === classId && e.skillId && e.possible > 0 && e.earned / e.possible >= 0.8) eligible.add(e.skillId);
    const used = new Set(state.used.map(i => i.id));
    for (const s of await r.support.list('adaptiveSessions')) {
      if (s.studentId !== studentId || s.sectionSubjectId !== classId) continue;
      const run: State = JSON.parse(s.state);
      const source = opened.find(p => p.row.id === s.poolId);
      if (source && !run.current) for (const skill of source.pool.skills)
        if (summarize(source.pool, run, skill.id).finding === 'mastered') eligible.add(skill.id);
      for (const a of [...run.answers, ...(run.coach?.checks ?? [])]) used.add(a.id);
      if (run.current) used.add(run.current);
      if (run.coach?.pending) used.add(run.coach.pending.id);
    }
    for (const id of eligible) if (skills.some(s => s.id === id)) state.skills[id] ??= { due: today, interval: 0, streak: 0 };
    const seen = new Set(opened.flatMap(p => p.pool.items.filter(i => used.has(i.id)).map(i => normalizePrompt(i.text))));
    const candidates = opened.filter(p => p.row.mode === 'PRACTICE').flatMap(({ row, pool }) => pool.items.map(item => ({ row, item })))
      .filter(p => skills.some(s => s.id === p.item.skillId) && !used.has(p.item.id) && !seen.has(normalizePrompt(p.item.text)))
      .sort((a, b) => a.item.difficulty - b.item.difficulty || a.row.id.localeCompare(b.row.id) || a.item.id.localeCompare(b.item.id));
    return { row, state, skills, opened, candidates };
  }
  private async view(r: Repositories, c: Awaited<ReturnType<ReviewService['context']>>, studentId: string, own: boolean, paused: boolean): Promise<ReviewLearner> {
    const { state } = c;
    const session = state.session;
    const current = session?.items.find(i => !i.optionId);
    const resolve = (q: ReviewItem) => c.opened.find(p => p.row.id === q.poolId)?.pool.items.find(i => i.id === q.id);
    const item = current && resolve(current);
    const reservedPrompts = new Set(state.used.map(q => c.opened.find(p => p.row.id === q.poolId)?.pool.items.find(i => i.id === q.id)?.text)
      .filter((text): text is string => !!text).map(normalizePrompt));
    const available = c.candidates.filter(p => !state.used.some(q => q.id === p.item.id) && !reservedPrompts.has(normalizePrompt(p.item.text)));
    const last = session?.items.filter(i => i.optionId).at(-1);
    const units = await r.content.listUnits();
    const refs = last && c.opened.find(p => p.row.id === last.poolId)?.row;
    const rules = (await r.support.list('rules')).filter(p => p.active && p.sectionSubjectId === refs?.sectionSubjectId && p.skillId === last?.skillId);
    const lessons = refs ? (await r.content.listLessons()).filter(l => l.status === 'PUBLISHED' && units.some(u => u.id === l.unitId && u.sectionSubjectId === refs.sectionSubjectId) &&
      (rules.some(p => p.lessonId === l.id) || l.unitId === refs.unitId)).map(({id, title}) => ({id, title})) : [];
    return { student: (await people(r)(studentId)).fullName,
      skills: c.skills.filter(s => state.skills[s.id]).map(s => ({id: s.id, nameAr: s.nameAr, nameEn: s.nameEn, ...state.skills[s.id], available: available.some(p => p.item.skillId === s.id)})),
      day: session?.day, answered: session?.items.filter(i => i.optionId).length ?? 0, total: session?.items.length ?? 0,
      ...(own && !paused && item && current ? {current: {id: item.id, text: item.text, options: item.options, canHelp: !!item.hint, ...(current.helped ? {hint: item.hint} : {})}} : {}),
      ...(own && !paused && last ? {last: {correct: !!last.correct, helped: last.helped, nextDue: last.nextDue!, lessons}} : {}),
    };
  }
  home(actor: AuthUser): Promise<ReviewHome> {
    return this.ctx.run(actor, ['STUDENT', 'TEACHER'], r => this.list(r, actor, actor.role === 'STUDENT'));
  }
  child(actor: AuthUser, studentId: string, schoolId: string): Promise<ReviewHome> {
    return this.ctx.child(actor, studentId, schoolId, r => this.list(r, {sub: studentId, role: 'STUDENT'}, false));
  }
  private async list(r: Repositories, actor: Pick<AuthUser, 'sub' | 'role'>, own: boolean): Promise<ReviewHome> {
    const paused = own && (await assistancePaused(r, actor.sub) || await verificationPending(r, actor.sub));
    const refs = classRefs(r);
    const classes: ReviewHome['classes'] = [];
    for (const cls of await visibleClasses(r, actor)) {
      const section = await r.academics.get('sections', cls.sectionId);
      const year = section && await r.academics.get('academicYears', section.academicYearId);
      if (!year || year.archived) continue;
      const ids = actor.role === 'TEACHER' ? await activeStudents(r, cls.id) : [actor.sub];
      const students: ReviewLearner[] = [];
      for (const student of ids) students.push(await this.view(r, await this.context(r, cls.id, student), student, own, paused));
      const ref = await refs(cls.id);
      classes.push({ id: cls.id, label: ref.subjectNameEn + ' · ' + ref.subjectNameAr + ' · ' + ref.sectionName, students });
    }
    return { paused, classes };
  }
  async command(actor: AuthUser, classId: string, questionId?: string, day?: string, optionId?: string) {
    const run = () => this.ctx.run(actor, ['STUDENT'], async r => {
      if (await assistancePaused(r, actor.sub) || await verificationPending(r, actor.sub)) throw new ConflictException('Complete the diagnostic, exam or verification before reviewing');
      const today = this.today();
      const c = await this.context(r, classId, actor.sub, today);
      const { state } = c;
      if (!questionId) {
        const session = state.session;
        if (!session || session.day !== today && session.items.every(i => i.optionId)) {
          const due = Object.entries(state.skills).filter(([, s]) => s.due <= today).sort((a, b) => a[1].due.localeCompare(b[1].due) || a[0].localeCompare(b[0]));
          const items: ReviewItem[] = [];
          const seen = new Set<string>();
          for (const [skillId] of due) {
            const candidate = c.candidates.find(p => p.item.skillId === skillId && !seen.has(normalizePrompt(p.item.text)));
            if (!candidate || items.length >= 5) continue;
            seen.add(normalizePrompt(candidate.item.text));
            items.push({ poolId: candidate.row.id, id: candidate.item.id, skillId, helped: false });
          }
          if (items.length) { state.session = {day: today, items}; state.used.push(...items.map(({poolId, id}) => ({poolId, id}))); }
        }
      } else {
        if (day !== state.session?.day) throw new ConflictException('Reload the current review');
        const previous = state.session?.items.find(i => i.id === questionId && i.optionId);
        if (previous?.optionId === optionId && optionId) return this.view(r, c, actor.sub, true, false);
        const q = state.session?.items.find(i => !i.optionId);
        if (!q || q.id !== questionId) throw new ConflictException('Answer the current review question');
        const item = c.opened.find(p => p.row.id === q.poolId)?.pool.items.find(i => i.id === q.id);
        if (!item) throw notFound();
        if (!optionId) {
          if (!item.hint) throw new BadRequestException('No approved hint');
          q.helped = true;
        } else {
          if (!item.options.some(o => o.id === optionId)) throw new BadRequestException('Select a current option');
          q.optionId = optionId; q.correct = item.key === optionId;
          state.skills[q.skillId] = reschedule(state.skills[q.skillId], today, q.correct, q.helped);
          q.nextDue = state.skills[q.skillId].due;
        }
      }
      if (c.row) await r.support.update('reviewStates', {...c.row, state: JSON.stringify(state)});
      else await r.support.create('reviewStates', {id: randomUUID(), schoolId: actor.schoolId!, sectionSubjectId: classId, studentId: actor.sub, state: JSON.stringify(state)});
      return this.view(r, c, actor.sub, true, false);
    });
    try { return await run(); } catch (e) { if (!questionId && e instanceof ConflictException) return run(); throw e; }
  }
}
