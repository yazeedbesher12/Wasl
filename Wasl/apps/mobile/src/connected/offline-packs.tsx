import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { offlineCopy, offlineOwner, restoreOfflineDraft, type MeDto, type OfflineDraft, type OfflineOwner, type OfflinePack, type OfflineResult } from '@wasl/shared';
import { Button, Card, Txt } from '../ui';
import { confirmAction, useConnected } from './context';
import { changeOfflinePacks, loadOfflinePacks, rememberOfflineOwner } from './offline-storage';

export function NativeOfflineDownload({ lessonId }: { lessonId: string }) {
  const { ar, user, api, go } = useConnected();
  const t = offlineCopy(ar);
  const owner = offlineOwner(user, ar ? 'ar' : 'en');
  const path = 'lessons/' + lessonId + '/offline-pack';
  const [available, setAvailable] = useState<boolean>();
  const [status, setStatus] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle');
  useEffect(() => {
    let active = true;
    api.call<{ available: boolean }>(path).then(d => { if (active) setAvailable(d.available); }, () => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [api, path]);
  async function download() {
    if (!owner || status === 'busy') return;
    setStatus('busy');
    const epoch = api.epoch;
    try {
      const pack = await api.call<OfflinePack>(path, 'POST', {});
      api.assertCurrent(epoch);
      if (pack.studentId !== owner.studentId || pack.schoolId !== owner.schoolId) throw new Error('Account changed');
      await changeOfflinePacks(owner, rows => rows.some(r => r.pack.id === pack.id)
        ? rows : [...rows, restoreOfflineDraft(pack)]);
      setStatus('saved');
    } catch { setStatus('error'); }
  }
  return <View style={{ gap: 8 }}>
    {available && <Button disabled={status === 'busy' || status === 'saved'} onPress={() => void download()}>{t.download}</Button>}
    {available === false && <Txt>{t.noPack}</Txt>}
    {status === 'saved' && <Txt>{t.downloaded}</Txt>}
    {status === 'error' && <Txt>{t.failure}</Txt>}
    <Button secondary onPress={() => void go({ page: 'offline' })}>{t.open}</Button>
  </View>;
}

export function NativeOfflineShelf({ owner }: { owner: OfflineOwner }) {
  const { ar, api } = useConnected();
  const t = offlineCopy(ar);
  const [rows, setRows] = useState<OfflineDraft[]>([]);
  const [notice, setNotice] = useState<'storage' | 'syncFailed' | 'unavailable'>();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const auto = useRef<() => void>(() => undefined);

  useEffect(() => {
    let active = true;
    loadOfflinePacks(owner).then(list => { if (active) setRows(list); }, () => { if (active) setNotice('storage'); });
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') auto.current(); });
    const online = () => auto.current();
    if (Platform.OS === 'web') globalThis.addEventListener('online', online);
    return () => {
      active = false;
      subscription.remove();
      if (Platform.OS === 'web') globalThis.removeEventListener('online', online);
    };
  }, [owner.studentId, owner.schoolId]); // Locale changes preserve the shelf.

  async function update(id: string, change: (draft: OfflineDraft) => OfflineDraft | null) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice(undefined);
    try {
      setRows(await changeOfflinePacks(owner, list => list.flatMap(row => {
        const next = row.pack.id === id ? change(row) : row;
        return next ? [next] : [];
      })));
    } catch { setNotice('storage'); }
    finally { lock.current = false; setBusy(false); }
  }

  async function sync(id?: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice(undefined);
    const epoch = api.epoch;
    try {
      const me = await api.call<MeDto>('me', 'GET', undefined, epoch);
      if (me.activeRole !== 'STUDENT' || me.id !== owner.studentId || me.activeSchoolId !== owner.schoolId) {
        await rememberOfflineOwner(me, owner.locale);
        setRows([]);
        setNotice('unavailable');
        return;
      }
      for (const { pack, read, answers } of (await loadOfflinePacks(owner)).filter(r => r.dirty && (!id || r.pack.id === id))) {
        const synced = await api.call<OfflineResult>('offline-packs/' + pack.id + '/sync', 'POST', { read, answers }, epoch);
        api.assertCurrent(epoch);
        setRows(await changeOfflinePacks(owner, list => list.map(row => row.pack.id === pack.id ? {
          ...row, synced, dirty: row.read !== read || JSON.stringify(row.answers) !== JSON.stringify(answers),
        } : row)));
      }
    } catch { setNotice('syncFailed'); }
    finally { lock.current = false; setBusy(false); }
  }
  auto.current = () => { if (rows.some(row => row.dirty)) void sync(); };

  return <View style={{ gap: 12 }}>
    <Txt title>{t.title}</Txt>
    {notice && <Txt accessibilityRole="alert">{t[notice]}</Txt>}
    {!rows.length && <Txt>{t.empty}</Txt>}
    {rows.map(draft => <Card key={draft.pack.id}>
      <Txt title>{draft.pack.title}</Txt><Txt>{draft.pack.body}</Txt>
      <Button secondary disabled={busy || draft.read} onPress={() => void update(draft.pack.id, row => ({ ...row, read: true, dirty: true }))}>
        {(draft.read ? '✓ ' : '') + t.read}
      </Button>
      {draft.pack.items.map(item => {
        const answer = draft.answers.find(a => a.questionId === item.id);
        return <View key={item.id} style={{ gap: 8, marginVertical: 8 }}>
          <Txt title>{item.text}</Txt>
          {item.hint && (draft.hints.includes(item.id) ? <Txt>{item.hint}</Txt>
            : <Button secondary disabled={busy || !!answer} onPress={() => void update(draft.pack.id, row =>
              ({ ...row, hints: [...new Set([...row.hints, item.id])] }))}>{t.hint}</Button>)}
          {item.options.map(option => <Button key={option.id} secondary disabled={busy || !!answer}
            onPress={() => void update(draft.pack.id, row => row.answers.some(a => a.questionId === item.id) ? row : ({
              ...row, dirty: true, answers: [...row.answers, { questionId: item.id, optionId: option.id, helped: row.hints.includes(item.id) }],
            }))}>{(answer?.optionId === option.id ? '✓ ' : '') + option.text}</Button>)}
        </View>;
      })}
      {draft.synced && <Txt>{t.checked + ' · ' + draft.synced.correct + '/' + draft.synced.answered}</Txt>}
      {draft.dirty ? <Txt>{t.pending}</Txt> : draft.synced && <Txt>{t.synced}</Txt>}
      <Button disabled={busy || !draft.dirty} onPress={() => void sync(draft.pack.id)}>{t.sync}</Button>
      <Button secondary disabled={busy} onPress={() => void (async () => {
        if (!draft.dirty || await confirmAction(ar ? 'تحذف الحزمة والتقدّم غير المتزامن؟' : 'Remove the pack and unsynced progress?'))
          await update(draft.pack.id, () => null);
      })()}>{t.remove}</Button>
    </Card>)}
  </View>;
}
