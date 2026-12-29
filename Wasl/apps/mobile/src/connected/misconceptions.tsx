import { useState } from 'react';
import { View } from 'react-native';
import { misconceptionCopy, type AdaptiveProgress, type MisconceptionDecision, type MisconceptionFinding, type MisconceptionSummary } from '@wasl/shared';
import { Button, Field, Select, Txt } from '../ui';
import { useConnected } from './context';

function TeacherReview({ finding: f, target, disabled, save }: {
  finding: MisconceptionFinding; target: NonNullable<MisconceptionSummary['reviewTarget']>; disabled: boolean;
  save: (sessionId: string, body: object) => void;
}) {
  const { ar } = useConnected();
  const t = misconceptionCopy(ar);
  const [decision, setDecision] = useState<MisconceptionDecision>('CONFIRM');
  const [note, setNote] = useState('');
  const [replacementId, setReplacement] = useState('');
  return <View style={{gap: 8}}>
    <Select label={ar ? 'قرار المعلّم' : 'Teacher decision'} value={decision} onChange={v => setDecision(v as MisconceptionDecision)} options={Object.entries(t.decisions).map(([value, label]) => ({value, label}))} />
    {decision === 'CORRECT' && <Select label={t.replacement} value={replacementId} onChange={setReplacement}
      options={target.alternatives.filter(m => m.id !== f.id && m.skillId === f.skillId).map(m => ({value: m.id, label: ar ? m.nameAr : m.nameEn}))} />}
    <Field label={t.note} value={note} maxLength={1000} multiline onChangeText={setNote} />
    <Button secondary disabled={disabled || !note.trim() || decision === 'CORRECT' && !replacementId}
      onPress={() => save(target.sessionId, { patternId: f.id, revision: target.revision, decision, note, ...(decision === 'CORRECT' ? {replacementId} : {}) })}>{t.save}</Button>
    {!!f.reviews?.length && <Txt>{t.history}</Txt>}
    {f.reviews?.map((r, i) => <Txt muted key={i}>{t.decisions[r.decision]} · {r.at} · {r.note}{r.replacementId && ' · ' + (target.alternatives.find(m => m.id === r.replacementId)?.[ar ? 'nameAr' : 'nameEn'] ?? r.replacementId)}</Txt>)}
  </View>;
}

export function NativeMisconceptions({ progress, teacher, disabled, send, review }: {
  progress: AdaptiveProgress; teacher: boolean; disabled: boolean;
  send: (route: string, body: object) => void; review: (sessionId: string, body: object) => void;
}) {
  const { ar, go } = useConnected();
  const data = progress.misconceptions;
  const t = misconceptionCopy(ar);
  if (!data?.findings.length) return null;
  return <View style={{gap: 10}}>
    <Txt title>{t.title}</Txt><Txt muted>{t.info}</Txt>
    {data.findings.map(f => <View key={f.id} style={{gap: 8}}>
      <Txt title>{(ar ? f.nameAr : f.nameEn) ?? t.pending}</Txt>
      <Txt>{t.status[f.status]}{f.decision && ' · ' + t.decisions[f.decision]}</Txt><Txt muted>{t.counts(f)}</Txt>
      {f.evidence?.map((e, i) => <Txt key={i}>{e.text} · {t.evidence}: {e.selected} · {e.helped ? t.assisted : t.independent}</Txt>)}
      {f.canConfirm && !progress.coaching?.check && (f.noFresh ? <Txt>{t.noFresh}</Txt> :
        <Button secondary disabled={disabled} onPress={() => send('misconceptions/verify', {patternId: f.id, revision: f.revision})}>{t.verify}</Button>)}
      {f.lessons.map(l => <Button secondary key={l.id} onPress={() => void go({page: 'lessons', id: l.id})}>{l.title}</Button>)}
      {teacher && data.reviewTarget && <TeacherReview key={f.id + ':' + data.reviewTarget.revision} finding={f} target={data.reviewTarget} disabled={disabled} save={review} />}
    </View>)}
  </View>;
}
