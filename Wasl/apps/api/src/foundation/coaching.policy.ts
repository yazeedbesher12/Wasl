import { ForbiddenException } from '@nestjs/common';
import type { SupportAction, SupportLevel, SupportSummary } from '@wasl/shared';
import type { Attempt, Pool, State } from './adaptive.engine';
import { misconceptionFocus } from './misconception.policy';
import { assessmentStatus } from './assessment.policy';
import type { Repositories } from './repositories';
import { visibleClasses } from './support.context';

export interface CoachingRecord {
  events: { skillId: string; level: SupportLevel; fallback?: boolean; exampleHash?: string }[];
  checks: (Attempt & { afterAnswers?: number })[];
  requests: number;
  pending?: { confirmationFor?: string; poolId: string; id: string; skillId: string; helped: boolean };
  last?: { skillId: string; level: SupportLevel; text?: string; locale: 'ar' | 'en'; sources: string; lessonIds: string[] };
}

// No item or key access. Official EXAM has no assistance flag, so deny while open.
export async function assistancePaused(r: Repositories, studentId: string) {
  const classes = new Set((await visibleClasses(r, { role: 'STUDENT', sub: studentId })).map(a => a.id));
  if ((await r.assessments.list()).some(a => classes.has(a.sectionSubjectId) &&
      a.type === 'EXAM' && assessmentStatus(a) === 'OPEN')) return true;
  const diagnostics = new Set((await r.support.list('adaptivePools')).filter(p =>
    p.mode === 'DIAGNOSTIC' && classes.has(p.sectionSubjectId)).map(p => p.id));
  return (await r.support.list('adaptiveSessions')).some(s => s.studentId === studentId &&
    diagnostics.has(s.poolId) && !!JSON.parse(s.state).current);
}

export async function verificationPending(r: Repositories, studentId: string) {
  return (await r.support.list('adaptiveSessions')).some(s => s.studentId === studentId &&
    !!JSON.parse(s.state).coach?.pending?.confirmationFor);
}

export async function allowAssistance(r: Repositories, studentId: string) {
  if (await assistancePaused(r, studentId)) throw new ForbiddenException('Assistance pauses during diagnostics and exams');
}

const levels: SupportLevel[] = ['guide', 'hint', 'example', 'foundation'];
export function supportHistory(pool: Pool, state: State): SupportSummary[] {
  return pool.skills.map(skill => {
    const checks = (state.coach?.checks ?? []).filter(a => a.skillId === skill.id);
    const events = (state.coach?.events ?? []).filter(e => e.skillId === skill.id);
    const answers = state.answers.filter(a => a.skillId === skill.id);
    const misses = [...answers, ...checks].filter(a => !a.correct).length;
    const last = checks.at(-1);
    const recent = checks.slice(-2);
    return { skill, misses, levels: events.map(e => e.fallback ? 'lesson' as const : e.level), checks: checks.length,
      independent: checks.filter(a => a.correct && !a.helped).length,
      assisted: checks.filter(a => a.correct && a.helped).length,
      needsTeacher: (recent.length === 2 && recent.every(a => !a.correct)) ||
        (checks.length >= 3 && !recent.some(a => a.correct && !a.helped)),
      last: !last ? undefined : !last.correct ? 'missed' as const : last.helped ? 'assisted' as const : 'independent' as const };
  }).filter(s => s.levels.length || s.checks || s.misses > 1);
}

export function supportPlan(pool: Pool, state: State, action: SupportAction = 'recommended') {
  const record = state.coach;
  const history = supportHistory(pool, state);
  // Old sessions have no interleaving marker. Keep their original ordering.
  const timeline: Attempt[] = [];
  const followups = record?.checks ?? [];
  let cursor = 0;
  for (const check of followups) {
    const boundary = check.afterAnswers ?? state.answers.length;
    timeline.push(...state.answers.slice(cursor, boundary), check);
    cursor = boundary;
  }
  timeline.push(...state.answers.slice(cursor));
  const stats = pool.skills.map(skill => {
    const attempts = timeline.filter(a => a.skillId === skill.id);
    const checks = followups.filter(a => a.skillId === skill.id);
    const prior = [...(state.prior[skill.id] ?? []), ...(state.diagnosticContext?.[skill.id] ?? [])];
    const local = attempts.map(a => a.correct ? a.helped ? 0.5 : 1 : 0);
    // Prior rows have no chronological ordering. Once enough local evidence
    // exists, prefer the most recent observations in this run.
    const recent = local.length >= pool.rules.minimum ? local.slice(-pool.rules.minimum) : [...prior, ...local];
    const misses = recent.filter(x => x < 1).length;
    const gap = misses >= 2 && recent.reduce((sum, v) => sum + v, 0) / recent.length < pool.rules.mastery;
    const summary = history.find(h => h.skill.id === skill.id);
    const justSucceeded = summary?.last === 'independent' && attempts.at(-1) === checks.at(-1);
    return { skill, gap, misses, checks, summary, justSucceeded };
  });
  const pattern = misconceptionFocus(pool, state);
  const current = pool.items.find(q => q.id === state.current);
  const target = stats.find(s => s.skill.id === (record?.pending?.skillId ?? pattern?.skillId ?? current?.skillId)) ??
    stats.filter(s => pool.targets.includes(s.skill.id)).sort((a, b) => b.misses - a.misses)[0];
  if (!target) return;
  const ancestors = new Set(target.skill.prerequisiteIds);
  for (const id of ancestors) stats.find(s => s.skill.id === id)?.skill.prerequisiteIds.forEach(p => ancestors.add(p));
  const gap = stats.find(s => ancestors.has(s.skill.id) && s.gap && !s.justSucceeded);
  const focus = record?.pending || pattern ? target : gap ?? target;
  const skill = focus.skill;
  const used = (record?.events ?? []).filter(e => e.skillId === skill.id).map(e => e.level);
  const previous = used.at(-1);
  const failedChecks = focus.checks.filter(a => !a.correct).length;
  const depth = focus.justSucceeded && !record?.last ? 0 :
    Math.min(3, Math.max(focus.misses, previous ? levels.indexOf(previous) + 1 : 0,
    failedChecks ? 3 : 0, gap ? 3 : 0, state.helped ? 1 : 0));
  const requested: Record<SupportAction, SupportLevel> = {
    start: 'guide', less: levels[Math.max(0, levels.indexOf(previous ?? 'guide') - 1)],
    simpler: 'foundation', hint: 'hint', example: 'example', foundation: 'foundation', recommended: levels[depth],
  };

  return { skill, level: pattern && action === 'recommended' ? 'foundation' as const : requested[action], prerequisite: !!gap && !record?.pending,
    needsTeacher: !!focus.summary?.needsTeacher,
    revision: state.answers.length + (record?.events.length ?? 0) + 2 * (record?.checks.length ?? 0) + Number(!!record?.pending),
    pauseForCheck: (record?.requests ?? 0) >= 5,
    variant: Math.min(1000, used.filter(l => l === 'example').length + 1) };
}
