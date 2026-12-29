import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { MisconceptionDecision, MisconceptionSummary } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import type { Pool, State } from './adaptive.engine';
import { randomUUID } from 'node:crypto';
import { loadMisconceptionReviews } from './misconception.reviews';
import { Snapshots } from './adaptive.snapshot';
import type { AdaptivePool, AdaptiveSession } from './entities';
import type { Repositories } from './repositories';
import { canVerify, misconceptionFindings, misconceptionRevision } from './misconception.policy';
import { SupportContext, notFound, requireEnrolled, staffClass } from './support.context';

@Injectable()
export class MisconceptionService {
  constructor(private ctx: SupportContext, private snapshots: Snapshots) {}

  async describe(r: Repositories, row: AdaptivePool, session: AdaptiveSession, pool: Pool, state: State, teacher: boolean, own: boolean): Promise<MisconceptionSummary | undefined> {
    const findings = misconceptionFindings(pool, state);
    if (!findings.length) return;
    const units = (await r.content.listUnits()).filter(u => u.sectionSubjectId === row.sectionSubjectId);
    const lessons = (await r.content.listLessons()).filter(l => l.status === 'PUBLISHED' && units.some(u => u.id === l.unitId));
    return { findings: findings.map(f => {
      const display = teacher ? f.definition : f.effective;
      return {
        id: f.definition.id, skillId: f.definition.skillId, nameAr: display?.nameAr, nameEn: display?.nameEn, status: f.status,
        observations: f.evidence.length, matching: f.matching.length, independent: f.independent.length,
        decision: f.review?.decision,
        lessons: f.effective ? lessons.filter(l => f.effective!.lessonIds.includes(l.id)).map(({ id, title }) => ({ id, title })) : [],
        ...(teacher ? { review: f.review, reviews: f.reviews, evidence: f.evidence.map(a => {
          const item = pool.items.find(i => i.id === a.id);
          return { questionId: a.id, text: item?.text ?? '', selected: item?.options.find(o => o.id === a.optionId)?.text ?? '',
            correct: a.correct, helped: a.helped, confirmation: !!a.confirmationFor };
        }) } : own ? { canConfirm: canVerify(f), revision: misconceptionRevision(state) } : {}),
      };
    }), ...(teacher ? { reviewTarget: { sessionId: session.id, revision: misconceptionRevision(state),
      alternatives: (pool.misconceptions ?? []).map(({ id, skillId, nameAr, nameEn }) => ({ id, skillId, nameAr, nameEn })) } } : {}) };
  }

  review(actor: AuthUser, id: string, patternId: string, revision: number, decision: MisconceptionDecision, note: string, replacementId?: string) {
    return this.ctx.run(actor, ['TEACHER'], async r => {
      const session = await r.support.get('adaptiveSessions', id);
      if (!session) throw notFound();
      await staffClass(r, actor, session.sectionSubjectId, true);
      await requireEnrolled(r, session.sectionSubjectId, session.studentId);
      const row = await r.support.get('adaptivePools', session.poolId);
      if (!row) throw notFound();
      const state: State = JSON.parse(session.state);
      await loadMisconceptionReviews(r, session.id, state);
      const pool = this.snapshots.open(row);
      const finding = misconceptionFindings(pool, state).find(f => f.definition.id === patternId);
      if (!finding) throw notFound();
      if (revision !== misconceptionRevision(state)) throw new ConflictException('The evidence changed. Reload before reviewing.');
      const replacement = pool.misconceptions?.find(m => m.id === replacementId);
      if (!note.trim() || (decision === 'CORRECT' && (!replacement || replacement.id === patternId || replacement.skillId !== finding.definition.skillId)) ||
          (decision !== 'CORRECT' && replacementId !== undefined)) throw new BadRequestException('Provide a review reason and a different approved pattern for the same skill when correcting.');
      const reviews = state.misconceptionReviews ??= {};
      const history = reviews[patternId] ??= [];
      if (history.length >= 50) throw new ConflictException('Review history limit reached');
      await r.support.create('misconceptionReviews', { id: randomUUID(), schoolId: session.schoolId,
        sectionSubjectId: session.sectionSubjectId, sessionId: session.id, patternId, decision,
        note: note.trim(), reviewedBy: actor.sub, createdAt: new Date(Math.max(Date.now(), Date.parse(history.at(-1)?.at ?? '') + 1 || 0)), replacementId: replacementId ?? null });
      return { saved: true };
    }, true);
  }
}
