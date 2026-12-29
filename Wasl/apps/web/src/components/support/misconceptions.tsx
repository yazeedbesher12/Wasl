import { useState } from 'react';
import Link from 'next/link';
import { misconceptionCopy, type AdaptiveProgress, type MisconceptionDecision, type MisconceptionFinding, type MisconceptionSummary } from '@wasl/shared';

function TeacherReview({ finding: f, target, ar, save }: {
  finding: MisconceptionFinding; target: NonNullable<MisconceptionSummary['reviewTarget']>; ar: boolean;
  save: (sessionId: string, body: object) => void;
}) {
  const t = misconceptionCopy(ar);
  const [decision, setDecision] = useState<MisconceptionDecision>('CONFIRM');
  const [note, setNote] = useState('');
  const [replacementId, setReplacement] = useState('');
  return <div className="adaptive-stack">
    <label>{ar ? 'قرار المعلّم' : 'Teacher decision'}<select value={decision} onChange={e => setDecision(e.target.value as MisconceptionDecision)}>
      {Object.entries(t.decisions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    {decision === 'CORRECT' && <label>{t.replacement}<select value={replacementId} onChange={e => setReplacement(e.target.value)}>
      <option value="">{ar ? 'اختر' : 'Choose'}</option>
      {target.alternatives.filter(m => m.id !== f.id && m.skillId === f.skillId).map(m => <option key={m.id} value={m.id}>{ar ? m.nameAr : m.nameEn}</option>)}
    </select></label>}
    <label>{t.note}<textarea maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label>
    <button className="button secondary" disabled={!note.trim() || decision === 'CORRECT' && !replacementId}
      onClick={() => save(target.sessionId, { patternId: f.id, revision: target.revision, decision, note, ...(decision === 'CORRECT' ? { replacementId } : {}) })}>{t.save}</button>
    {!!f.reviews?.length && <details><summary>{t.history}</summary>{f.reviews.map((r, i) => <p key={i}>
      {t.decisions[r.decision]} · {r.at} · {r.note}{r.replacementId && ' · ' + (target.alternatives.find(m => m.id === r.replacementId)?.[ar ? 'nameAr' : 'nameEn'] ?? r.replacementId)}
    </p>)}</details>}
  </div>;
}

export function MisconceptionPanel({ progress, ar, teacher, lesson, send, review }: {
  progress: AdaptiveProgress; ar: boolean; teacher: boolean; lesson?: (id: string) => string;
  send: (route: string, body: object) => void; review: (sessionId: string, body: object) => void;
}) {
  const data = progress.misconceptions;
  const t = misconceptionCopy(ar);
  if (!data?.findings.length) return null;
  return <section className="adaptive-stack" aria-label={t.title}>
    <h4>{t.title}</h4><p>{t.info}</p>
    {data.findings.map(f => <div key={f.id} className="adaptive-row">
      <strong>{(ar ? f.nameAr : f.nameEn) ?? t.pending}</strong>
      <p>{t.status[f.status]}{f.decision && ' · ' + t.decisions[f.decision]}</p><p>{t.counts(f)}</p>
      {f.evidence?.map((e, i) => <p key={i}>{e.text} · {t.evidence}: {e.selected} · {e.helped ? t.assisted : t.independent}</p>)}
      {f.canConfirm && !progress.coaching?.check && (f.noFresh ? <p>{t.noFresh}</p> :
        <button className="button secondary" onClick={() => send('misconceptions/verify', { patternId: f.id, revision: f.revision })}>{t.verify}</button>)}
      {f.lessons.map(l => lesson ? <p key={l.id}><Link href={lesson(l.id)}>{l.title}</Link></p> : <p key={l.id}>{l.title}</p>)}
      {teacher && data.reviewTarget && <TeacherReview key={f.id + ':' + data.reviewTarget.revision} finding={f} target={data.reviewTarget} ar={ar} save={review} />}
    </div>)}
  </section>;
}
