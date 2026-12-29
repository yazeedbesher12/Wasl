import { BadRequestException, ConflictException, HttpException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { AdaptiveProgress, Coaching, Locale, SupportAction, TutorAnswerDto } from '@wasl/shared';
import { AiService } from '../ai/ai.service';
import type { AuthUser } from '../auth/auth.types';
import type { Item, Pool, State } from './adaptive.engine';
import { canVerify, misconceptionFindings, misconceptionFocus, misconceptionRevision, tagAttempt } from './misconception.policy';
import { loadMisconceptionReviews, serializeAdaptiveState } from './misconception.reviews';
import { pendingReview } from './review.engine';
import { Snapshots } from './adaptive.snapshot';
import { allowAssistance, assistancePaused, supportHistory, supportPlan } from './coaching.policy';
import type { AdaptivePool, AdaptiveSession } from './entities';
import type { Repositories } from './repositories';
import { SupportContext, notFound, requireEnrolled } from './support.context';

const stale = () => new ConflictException('Your practice changed. Reload to continue.');
const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
type Context = { r: Repositories; row: AdaptivePool; session: AdaptiveSession; pool: Pool; state: State };

async function openClass(r: Repositories, row: AdaptivePool) {
  const cls = await r.academics.get('sectionSubjects', row.sectionSubjectId);
  const section = cls && await r.academics.get('sections', cls.sectionId);
  const year = section && await r.academics.get('academicYears', section.academicYearId);
  return year && !year.archived;
}

async function resources(r: Repositories, row: AdaptivePool, skillId: string, preferred: string[] = []) {
  const units = (await r.content.listUnits()).filter(u => u.sectionSubjectId === row.sectionSubjectId);
  const rules = (await r.support.list('rules')).filter(rule => rule.active && rule.skillId === skillId &&
    rule.sectionSubjectId === row.sectionSubjectId && rule.lessonId);
  const published = (await r.content.listLessons()).filter(l => l.status === 'PUBLISHED' && units.some(u => u.id === l.unitId));
  const linked = published.filter(l => rules.some(rule => rule.lessonId === l.id));
  const targeted = published.filter(l => preferred.includes(l.id));
  const selected = (targeted.length ? targeted : linked.length ? linked : published.filter(l => l.unitId === row.unitId))
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)).slice(0, 8);
  return { lessons: selected.map(({ id, title }) => ({ id, title })),
    digest: createHash('sha256').update(JSON.stringify(selected)).digest('hex') };
}

@Injectable()
export class CoachingService {
  constructor(private ctx: SupportContext, private snapshots: Snapshots, private ai: AiService) {}

  private run<T>(actor: AuthUser, id: string, fn: (ctx: Context) => Promise<T>) {
    return this.ctx.run(actor, ['STUDENT'], async r => {
      const row = await r.support.get('adaptivePools', id);
      if (!row) throw notFound();
      await requireEnrolled(r, row.sectionSubjectId, actor.sub);
      if (await pendingReview(r, actor.sub, row.sectionSubjectId)) throw stale();
      const session = (await r.support.list('adaptiveSessions')).find(s => s.studentId === actor.sub && s.poolId === id);
      if (!session) throw notFound();
      await allowAssistance(r, actor.sub);
      if (!await openClass(r, row)) throw notFound();
      const state: State = JSON.parse(session.state);
      await loadMisconceptionReviews(r, session.id, state);
      return fn({ r, row, state, pool: this.snapshots.open(row), session });
    });
  }

  private async pendingItem({ r, row, state }: Context): Promise<Item> {
    const pending = state.coach?.pending;
    if (!pending) throw stale();
    const from = await r.support.get('adaptivePools', pending.poolId);
    if (!from || from.sectionSubjectId !== row.sectionSubjectId || (from.id !== row.id && from.mode !== 'PRACTICE')) throw notFound();
    const item = this.snapshots.open(from).items.find(i => i.id === pending.id && i.skillId === pending.skillId);
    if (!item) throw notFound();
    return item;
  }

  private async fresh({ r, row, session, pool }: Context, skillId: string, patternId?: string) {
    const used = new Set<string>();
    const seenText = new Set<string>();
    const visited = new Set<string>();
    const others = (await r.support.list('adaptivePools')).filter(p => p.sectionSubjectId === row.sectionSubjectId &&
      p.id !== row.id).sort((a, b) => a.id.localeCompare(b.id));
    for (const other of await r.support.list('adaptiveSessions')) {
      if (other.studentId !== session.studentId || other.sectionSubjectId !== row.sectionSubjectId) continue;
      visited.add(other.poolId);
      const run: State = JSON.parse(other.state);
      if (run.current) used.add(run.current);
      if (run.coach?.pending) used.add(run.coach.pending.id);
      for (const item of [...run.answers, ...(run.coach?.checks ?? [])]) used.add(item.id);
    }
    // Prior diagnostics can exclude a seen prompt but cannot supply a new check.
    const choices = [{ row, pool }];
    for (const other of others) {
      if (other.mode === 'PRACTICE') choices.push({ row: other, pool: this.snapshots.open(other) });
      else if (visited.has(other.id)) {
        for (const question of this.snapshots.open(other).items) {
          if (used.has(question.id)) seenText.add(normalize(question.text));
        }
      }
    }
    for (const choice of choices) for (const q of choice.pool.items) if (used.has(q.id)) seenText.add(normalize(q.text));
    for (const choice of choices) {
      const item = choice.pool.items.filter(q => q.skillId === skillId && (!patternId || choice.row.id === row.id && q.misconceptionTags?.some(t => t.misconceptionId === patternId)) && !used.has(q.id) && !seenText.has(normalize(q.text)))
        .sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id))[0];
      if (item) return { id: item.id, poolId: choice.row.id, skillId, helped: false };
    }
  }

  async describe(context: Context, own: boolean): Promise<Partial<AdaptiveProgress>> {
    const { r, row, state, session, pool } = context;
    const supportHistoryRows = supportHistory(pool, state);
    const summary = supportHistoryRows.length ? { supportHistory: supportHistoryRows } : {};
    if (!own) return summary;
    if (!await openClass(r, row) || await assistancePaused(r, session.studentId)) return { assistancePaused: true };
    const plan = supportPlan(pool, state);
    if (!plan) return summary;
    const refs = await resources(r, row, plan.skill.id, misconceptionFocus(pool, state)?.lessonIds);
    const coaching: Coaching = { skill: plan.skill, recommended: plan.level, prerequisite: plan.prerequisite,
      lessons: refs.lessons, revision: plan.revision, needsTeacher: plan.needsTeacher, pauseForCheck: plan.pauseForCheck };
    const last = state.coach?.last;
    if (last && last.skillId === plan.skill.id && last.sources === refs.digest) {
      coaching.message = { text: last.text, locale: last.locale, fallback: !last.text, level: last.level };
      coaching.lessons = refs.lessons.filter(l => last.lessonIds.includes(l.id));
      if (!state.coach?.pending) coaching.noFresh = !(await this.fresh(context, plan.skill.id));
    }
    if (state.coach?.pending) {
      const { id, text, options } = await this.pendingItem(context);
      coaching.check = { id, text, options, helped: state.coach.pending.helped, confirmation: !!state.coach.pending.confirmationFor };
    }
    return { ...summary, coaching };
  }

  async explain(actor: AuthUser, id: string, revision: number, action: SupportAction, locale: Locale) {
    // Never hold a database transaction open while the model is running.
    const prepared = await this.run(actor, id, async ({ r, row, state, session, pool }) => {
      if (state.coach?.pending?.confirmationFor) throw stale();
      const plan = supportPlan(pool, state, action);
      if (!plan || plan.revision !== revision || plan.needsTeacher || plan.pauseForCheck) throw stale();
      const refs = await resources(r, row, plan.skill.id, misconceptionFocus(pool, state)?.lessonIds);
      if (!refs.lessons.length) throw new BadRequestException('No published lesson available');
      return { plan, refs, before: session.state, reviewRevision: misconceptionRevision(state), classId: row.sectionSubjectId };
    });
    const { plan, refs } = prepared;
    const lessonIds = refs.lessons.map(l => l.id);
    let result: TutorAnswerDto | undefined;
    try {
      result = await this.ai.ask(actor, { sectionSubjectId: prepared.classId, locale, lessonId: lessonIds[0],
        question: locale === 'ar' ? plan.skill.nameAr : plan.skill.nameEn },
      { level: plan.level, variant: plan.variant, simpler: action === 'simpler', lessonIds });
    } catch (error) {
      if (!(error instanceof HttpException) || ![422, 429, 502, 503, 504].includes(error.getStatus())) throw error;
    }
    return this.run(actor, id, async context => {
      const { r, row, session, state, pool } = context;
      if (session.state !== prepared.before || misconceptionRevision(state) !== prepared.reviewRevision || (await resources(r, row, plan.skill.id, misconceptionFocus(pool, state)?.lessonIds)).digest !== refs.digest) throw stale();
      const cited = result?.citations.filter(c => lessonIds.includes(c.lessonId) && c.quote.trim()).map(c => c.lessonId) ?? [];
      const answer = result?.answer?.trim();
      const exampleHash = plan.level === 'example' && answer ? createHash('sha256').update(normalize(answer)).digest('hex') : undefined;
      const forbidden = [...pool.items];
      if (state.coach?.pending) forbidden.push(await this.pendingItem(context));
      const safe = result?.grounded && cited.length && answer && answer.length <= 6000 &&
        !forbidden.some(item => normalize(answer).includes(normalize(item.text))) &&
        !(exampleHash && state.coach?.events.some(e => e.exampleHash === exampleHash));
      const record = state.coach ??= { events: [], checks: [], requests: 0 };
      record.requests++;
      record.last = { skillId: plan.skill.id, level: plan.level, locale, sources: refs.digest,
        text: safe ? answer : undefined, lessonIds: safe ? cited : lessonIds };
      record.events.push({ skillId: plan.skill.id, level: plan.level, fallback: !safe, exampleHash: safe ? exampleHash : undefined });
      if (record.pending) record.pending.helped = true;
      else if (state.current) { state.teacherHint ??= state.helped; state.helped = true; }
      await r.support.update('adaptiveSessions', { ...session, state: serializeAdaptiveState(state) });
      return { saved: true };
    });
  }

  hasConfirmation(context: Context, patternId: string) {
    const finding = misconceptionFindings(context.pool, context.state).find(f => f.definition.id === patternId);
    return finding && canVerify(finding) ? this.fresh(context, finding.definition.skillId, patternId).then(Boolean) : Promise.resolve(false);
  }

  startConfirmation(actor: AuthUser, id: string, patternId: string, revision: number) {
    return this.run(actor, id, async context => {
      const { r, session, state, pool } = context;
      if (state.coach?.pending?.confirmationFor === patternId) return { saved: true };
      if (state.coach?.pending || revision !== misconceptionRevision(state)) throw stale();
      const finding = misconceptionFindings(pool, state).find(f => f.definition.id === patternId);
      if (!finding || !canVerify(finding)) throw stale();
      const pending = await this.fresh(context, finding.definition.skillId, patternId);
      if (!pending) throw new ConflictException('No fresh approved verification question');
      const record = state.coach ??= { events: [], checks: [], requests: 0 };
      record.pending = { ...pending, confirmationFor: patternId };
      record.requests = 0;
      delete record.last;
      await r.support.update('adaptiveSessions', { ...session, state: serializeAdaptiveState(state) });
      return { saved: true };
    });
  }

  startCheck(actor: AuthUser, id: string, revision: number) {
    return this.run(actor, id, async context => {
      const { r, row, session, state, pool } = context;
      const record = state.coach;
      if (record?.pending) return { saved: true };
      const plan = supportPlan(pool, state);
      if (!record?.last || !plan || plan.needsTeacher || plan.revision !== revision ||
          record.last.skillId !== plan.skill.id || record.last.sources !== (await resources(r, row, plan.skill.id, misconceptionFocus(pool, state)?.lessonIds)).digest) throw stale();
      record.pending = await this.fresh(context, plan.skill.id);
      if (!record.pending) throw new ConflictException('No fresh approved question');
      record.requests = 0;
      delete record.last;
      await r.support.update('adaptiveSessions', { ...session, state: serializeAdaptiveState(state) });
      return { saved: true };
    });
  }

  answerCheck(actor: AuthUser, id: string, questionId: string, optionId: string) {
    return this.run(actor, id, async context => {
      const { r, session, state } = context;
      const record = state.coach;
      const previous = record?.checks.find(a => a.id === questionId);
      if (previous?.optionId === optionId) return { saved: true };
      if (!record?.pending || record.pending.id !== questionId) throw stale();
      const q = await this.pendingItem(context);
      if (!q.options.some(o => o.id === optionId)) throw new BadRequestException('Choose an option on the current check');
      record.checks.push({ misconceptionId: record.pending.poolId === context.row.id ? tagAttempt(q, optionId) : undefined, confirmationFor: record.pending.confirmationFor, id: q.id, skillId: q.skillId, optionId, helped: record.pending.helped,
        correct: q.key === optionId, afterAnswers: state.answers.length });
      record.requests = 0;
      delete record.pending;
      delete record.last;
      await r.support.update('adaptiveSessions', { ...session, state: serializeAdaptiveState(state) });
      return { saved: true };
    });
  }
}
