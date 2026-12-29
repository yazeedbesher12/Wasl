import type { MisconceptionDecision } from '@wasl/shared';
import type { State } from './adaptive.engine';
import type { Repositories } from './repositories';

/** Reviews are an append-only ledger, separate from immutable learner answers. */
export async function loadMisconceptionReviews(r: Repositories, sessionId: string, state: State) {
  state.misconceptionReviews = {};
  const rows = (await r.support.list('misconceptionReviews')).filter(r => r.sessionId === sessionId)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  for (const row of rows) (state.misconceptionReviews[row.patternId] ??= []).push({
    decision: row.decision as MisconceptionDecision, note: row.note, by: row.reviewedBy, at: row.createdAt.toISOString(),
    ...(row.replacementId ? { replacementId: row.replacementId } : {}),
  });
}
export function serializeAdaptiveState(state: State) {
  const { misconceptionReviews: _reviews, ...learnerState } = state;
  return JSON.stringify(learnerState);
}
