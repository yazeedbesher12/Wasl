import type { AdaptiveItem, AdaptiveSkill, Finding } from '@wasl/shared';

export interface Item extends AdaptiveItem { options: { id: string; text: string }[]; key: string }
export interface Rules { minimum: number; mastery: number; foundation: number }
export function adaptiveRules(minimum = 3, mastery = 0.8, foundation = 0.4): Rules {
  if (!Number.isInteger(minimum) || minimum < 2 || minimum > 50 ||
      !(0 < foundation && foundation < mastery && mastery <= 1 && mastery > 0.5))
    throw new Error('Invalid adaptive thresholds. Require 2–50 observations and 0 < foundation < mastery <= 1 with mastery above 0.5');
  return { minimum, mastery, foundation };
}
export interface Pool {
  misconceptions?: import('@wasl/shared').MisconceptionDefinition[];
  skills: AdaptiveSkill[]; targets: string[]; items: Item[]; rules: Rules;
}
export interface Attempt { misconceptionId?: string; confirmationFor?: string; id: string; skillId: string; optionId: string; helped: boolean; correct: boolean }
export interface State {
  misconceptionReviews?: Record<string, import('@wasl/shared').MisconceptionReview[]>;
  // From completed diagnoses, used for explanation choice only.
  diagnosticContext?: Record<string, number[]>;
  teacherHint?: boolean;
  coach?: import('./coaching.policy').CoachingRecord;
  prior: Record<string, number[]>; answers: Attempt[]; current: string | null; helped: boolean;
}

export function summarize(pool: Pool, state: State, skillId: string) {
  const rows = state.answers.filter(a => a.skillId === skillId);
  const independent = rows.filter(a => a.correct && !a.helped).length;
  const assisted = rows.filter(a => a.correct && a.helped).length;
  const helped = rows.filter(a => a.helped).length;
  const total = rows.length;
  const available = pool.items.filter(i => i.skillId === skillId).length;
  const finding: Finding = total < pool.rules.minimum ? 'insufficient'
    : independent >= pool.rules.minimum && independent / total >= pool.rules.mastery ? 'mastered'
    : (independent + assisted) / total < pool.rules.foundation ? 'foundation' : 'practice';
  return { total, independent, assisted, helped, available, finding };
}

// Topological order is frozen at publication. Under-sampled prerequisites get
// first opportunity. Missing or exhausted prerequisites never block the learner.
export function select(pool: Pool, state: State, limit: number): string | null {
  if (state.answers.length >= limit) return null;
  const used = new Set([...state.answers, ...(state.coach?.checks ?? [])].map(a => a.id));
  const ready = new Set<string>();
  const choices = pool.skills.map((skill, order) => {
    const rows = state.answers.filter(a => a.skillId === skill.id);
    const practiceChecks = (state.coach?.checks ?? []).filter(a => a.skillId === skill.id);
    const observations = [...(state.prior[skill.id] ?? []), ...[...rows, ...practiceChecks].map(a => a.correct ? (a.helped ? 0.5 : 1) : 0)];
    const enough = observations.length >= pool.rules.minimum;
    const score = enough ? observations.reduce((s, v) => s + v, 0) / observations.length : 0.5;
    const difficulty = !enough ? 2 : score >= pool.rules.mastery ? 3 : score < pool.rules.foundation ? 1 : 2;
    const items = pool.items.filter(i => i.skillId === skill.id && !used.has(i.id))
      .sort((a, b) => Math.abs(a.difficulty - difficulty) - Math.abs(b.difficulty - difficulty) || a.id.localeCompare(b.id));
    const blocked = skill.prerequisiteIds.some(id => !ready.has(id));
    if (!items.length || (!blocked && ((enough && score >= pool.rules.mastery) || rows.length >= pool.rules.minimum))) ready.add(skill.id);
    const target = pool.targets.includes(skill.id);
    const priority = blocked ? 4 : !target && ready.has(skill.id) ? 3 : rows.length < pool.rules.minimum ? 0 : difficulty === 3 ? 2 : 1;
    return { item: items[0], priority, seen: rows.length, order };
  });
  return choices.filter(c => c.item).sort((a, b) => a.priority - b.priority || a.seen - b.seen || a.order - b.order)[0]?.item.id ?? null;
}
