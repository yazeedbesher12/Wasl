import { createHash } from 'node:crypto';
import type { MisconceptionDefinition, MisconceptionStatus } from '@wasl/shared';
import type { Attempt, Item, Pool, State } from './adaptive.engine';

export const normalizePrompt = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
export const misconceptionRevision = (state: State) => Number.parseInt(createHash('sha256').update(JSON.stringify(state)).digest('hex').slice(0, 12), 16);
export function tagAttempt(item: Item, optionId: string) {
  return item.misconceptionTags?.find(t => t.optionId === optionId)?.misconceptionId;
}

/** Teacher-approved distractors are evidence of a possible approach, never a psychological diagnosis. */
export function misconceptionFindings(pool: Pool, state: State) {
  const attempts = [...state.answers, ...(state.coach?.checks ?? [])];
  return (pool.misconceptions ?? []).flatMap(definition => {
    const evidence = attempts.filter(a => a.skillId === definition.skillId &&
      (a.misconceptionId === definition.id || a.confirmationFor === definition.id));
    if (!evidence.length) return [];
    const matching = evidence.filter(a => !a.correct && a.misconceptionId === definition.id);
    const independent = matching.filter(a => !a.helped);
    const checks = evidence.filter(a => a.confirmationFor === definition.id);
    // Confirmation must reproduce the pattern independently on a different normalized prompt.
    const prompts = new Set(independent.map(a => normalizePrompt(pool.items.find(i => i.id === a.id)?.text ?? '')).filter(Boolean));
    const supported = prompts.size >= 2 && checks.some(a => !a.helped && !a.correct && a.misconceptionId === definition.id);
    const status: MisconceptionStatus = supported ? 'supported' : checks.length || !independent.length ? 'inconclusive' : 'suspected';
    const reviews = state.misconceptionReviews?.[definition.id] ?? [];
    const review = reviews.at(-1);
    const effective = review?.decision === 'REJECT' ? undefined : review?.decision === 'CORRECT'
      ? pool.misconceptions?.find(m => m.id === review.replacementId) : review?.decision === 'CONFIRM' || supported ? definition : undefined;
    return [{ definition, evidence, matching, independent, status, reviews, review, effective }];
  });
}

export function misconceptionFocus(pool: Pool, state: State): MisconceptionDefinition | undefined {
  return misconceptionFindings(pool, state).find(f => {
    if (!f.effective) return false;
    const last = state.coach?.checks.filter(a => a.skillId === f.effective!.skillId).at(-1);
    // Keep the evidence, but let fresh independent success return coaching to its normal ladder.
    return !(last?.correct && !last.helped && (last.afterAnswers ?? state.answers.length) >= state.answers.length);
  })?.effective;
}

export function canVerify(finding: ReturnType<typeof misconceptionFindings>[number]) {
  return finding.status === 'suspected' && !finding.review && finding.independent.length > 0;
}
