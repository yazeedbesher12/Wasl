
'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { formatSchoolDate, formatSchoolNumber } from '@wasl/shared';
import { Button, Feedback, Loading } from '@/components/design-system';
import { useApiSession } from '@/components/connected/session';
import { requestError, translate } from './model';

const Notices = createContext<(message: string) => void>(() => {});
export function SchoolNotices({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ key: string }>();
  const { t } = useSchoolLanguage();
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 6500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return <Notices.Provider value={key => setNotice({ key })}>
    {notice && <Feedback tone="success" actions={<Button variant="quiet" onClick={() => setNotice(undefined)}>{t('close')}</Button>}>{t(notice.key)}</Feedback>}
    {children}
  </Notices.Provider>;
}

export function useSchoolLanguage() {
  const { locale } = useApiSession();
  return {
    locale, t: (key: string) => translate(locale, key),
    date: (value: string, time = false) => formatSchoolDate(locale, value, time),
    number: (value: number) => formatSchoolNumber(locale, value),
  };
}

export function useSchoolLoad<T>(read: () => Promise<T>) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ read: typeof read; version: number; data?: T; error?: unknown }>();
  const { refresh, generation } = useApiSession();
  useEffect(() => {
    const epoch = generation.current;
    let current = true;
    void Promise.resolve().then(read).then(data => {
      if (current && generation.current === epoch) setResult({ read, version, data });
    }, error => {
      if (!current || generation.current !== epoch) return;
      setResult({ read, version, error });
      if (error?.status === 401) void refresh();
    });
    return () => { current = false; };
  }, [read, version, generation, refresh]);
  return {
    ...(result?.read === read && result.version === version ? result : {}),
    retry: () => setVersion(v => v + 1),
  };
}

export function RequestState({ error, retry }: { error?: unknown; retry: () => void }) {
  const { t, locale } = useSchoolLanguage();
  return error
    ? <Feedback tone="danger" actions={<Button onClick={retry}>{t('retry')}</Button>}>{requestError(locale, error)}</Feedback>
    : <Loading label={t('loading')} />;
}

export function useSchoolMutation() {
  const announce = useContext(Notices);
  const { refresh, generation } = useApiSession();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function run<T>(operation: () => Promise<T>, success = 'saved') {
    if (lock.current) return;
    const epoch = generation.current;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const result = await operation();
      if (epoch !== generation.current) return;
      announce(success);
      return result;
    } catch (error) {
      if (epoch !== generation.current) return;
      setError(error);
      if ((error as { status?: number })?.status === 401) void refresh();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run, clear: () => setError(undefined) };
}

export function MutationError({ error }: { error?: unknown }) {
  const { locale } = useSchoolLanguage();
  return error ? <Feedback tone="danger">{requestError(locale, error)}</Feedback> : null;
}
