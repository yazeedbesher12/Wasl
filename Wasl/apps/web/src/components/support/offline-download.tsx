'use client';

import { useEffect, useState } from 'react';
import { offlineCopy, offlineKey, offlineOwner, restoreOfflineDraft, type OfflineDraft, type OfflinePack } from '@wasl/shared';
import { useApiSession } from '../connected/session';
import { api } from '@/lib/connected/http';

const SHELF = '/offline/index.html';

async function installShelf() {
  if (!('serviceWorker' in navigator)) throw new Error('Offline storage unavailable');
  const registration = await navigator.serviceWorker.register('/offline/sw.js');
  const worker = registration.installing ?? registration.waiting ?? registration.active;
  if (!worker) throw new Error('Offline shelf unavailable');
  if (worker.state === 'activated') return;
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => { worker.removeEventListener('statechange', check); reject(new Error('Offline shelf timed out')); }, 15000);
    function check() {
      if (worker!.state !== 'activated' && worker!.state !== 'redundant') return;
      window.clearTimeout(timer);
      worker!.removeEventListener('statechange', check);
      if (worker!.state === 'activated') resolve();
      else reject(new Error('Offline shelf installation failed'));
    }
    worker.addEventListener('statechange', check);
    check();
  });
}

export function OfflineLink({ ar }: { ar: boolean }) {
  return <a className="button secondary" href={SHELF}>{offlineCopy(ar).open}</a>;
}

export function OfflineDownload({ lessonId }: { lessonId: string }) {
  const { user, locale, generation } = useApiSession();
  const owner = offlineOwner(user, locale);
  const t = offlineCopy(locale === 'ar');
  const path = 'lessons/' + lessonId + '/offline-pack';
  const [available, setAvailable] = useState<boolean>();
  const [status, setStatus] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle');
  useEffect(() => {
    let active = true;
    api<{ available: boolean }>(path).then(d => { if (active) setAvailable(d.available); }, () => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [path]);
  if (!owner) return null;
  const key = offlineKey(owner);

  async function download() {
    const epoch = generation.current;
    setStatus('busy');
    try {
      await installShelf();
      const pack = await api<OfflinePack>(path, 'POST', {});
      if (epoch !== generation.current || pack.studentId !== owner!.studentId || pack.schoolId !== owner!.schoolId) throw new Error('Session changed');
      const rows: OfflineDraft[] = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (!rows.some(row => row.pack.id === pack.id)) rows.push(restoreOfflineDraft(pack));
      localStorage.setItem(key, JSON.stringify(rows));
      setStatus('saved');
    } catch { setStatus('error'); }
  }

  return <div className="adaptive-stack">
    {available && <button className="button" disabled={status === 'busy' || status === 'saved'} onClick={() => void download()}>{t.download}</button>}
    {available === false && <p>{t.noPack}</p>}
    {status === 'saved' && <p role="status">{t.downloaded}</p>}
    {status === 'error' && <p role="alert">{t.failure}</p>}
    <OfflineLink ar={locale === 'ar'} />
  </div>;
}
