'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { formatSchoolDate, formatSchoolNumber } from '@wasl/shared';
import { Button, Feedback, Loading } from '@/components/design-system';
import { useApiSession } from '@/components/connected/session';
import { requestMessage, translation, type CopyKey } from '@/lib/platform/copy';

const Notice = createContext<(message: CopyKey) => void>(() => {});
export function PlatformFeedback({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<CopyKey>();
  const { locale } = useApiSession();
  const t = translation(locale);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 6500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return <Notice.Provider value={setNotice}>
    {notice && <Feedback tone="success" actions={<Button variant="quiet" onClick={() => setNotice(undefined)}>{t('close')}</Button>}>{t(notice)}</Feedback>}
    {children}
  </Notice.Provider>;
}

export function usePlatformLanguage() {
  const { locale } = useApiSession();
  return {
    t: translation(locale), locale,
    number: (value: number) => formatSchoolNumber(locale, value),
    date: (value: string) => formatSchoolDate(locale, value),
  };
}

export function useLoad<T>(read: () => Promise<T>, version = 0) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ read: typeof read; attempt: number; version: number; data?: T; error?: unknown }>();
  const { refresh } = useApiSession();
  useEffect(() => {
    let current = true;
    read().then(data => {
      if (current) setResult({ read, attempt, version, data });
    }).catch(error => {
      if (!current) return;
      setResult({ read, attempt, version, error });
      if (error?.status === 401) void refresh();
    });
    return () => { current = false; };
  }, [read, attempt, version, refresh]);
  return {
    ...(result?.read === read && result.attempt === attempt && result.version === version ? result : {}),
    retry: () => setAttempt(previous => previous + 1),
  };
}
export function RequestState({ error, retry }: { error?: unknown; retry: () => void }) {
  const { t } = usePlatformLanguage();
  if (!error) return <Loading label={t('loading')} />;
  return <Feedback tone="danger" actions={<Button onClick={retry}>{t('retry')}</Button>}>{t(requestMessage(error))}</Feedback>;
}

export function useMutation() {
  const publish = useContext(Notice);
  const { refresh, generation } = useApiSession();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function run<T>(work: () => Promise<T>, message: CopyKey) {
    if (lock.current) return;
    const epoch = generation.current;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const result = await work();
      if (epoch !== generation.current) return;
      publish(message);
      return result;
    } catch (failure) {
      if (epoch === generation.current) {
        setError(failure);
        if ((failure as { status?: number })?.status === 401) void refresh();
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { busy, error, clear: () => setError(undefined), run };
}
export function MutationError({ error }: { error: unknown }) {
  const { t } = usePlatformLanguage();
  if (!error) return null;
  return <Feedback tone="danger">{t(requestMessage(error))}</Feedback>;
}
