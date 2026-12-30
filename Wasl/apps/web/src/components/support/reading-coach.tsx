'use client';

import { useEffect, useRef, useState } from 'react';
import { englishWords, readingCopy, type ReadingCoachView } from '@wasl/shared';
import { api } from '@/lib/connected/http';

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type Constructor = new () => Recognition;

export function ReadingCoach({ lessonId, ar, teacher = false, readOnly = false }: { lessonId: string; ar: boolean; teacher?: boolean; readOnly?: boolean }) {
  const t = readingCopy(ar);
  const path = 'lessons/' + lessonId + '/reading-coach';
  const [data, setData] = useState<ReadingCoachView>();
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<'idle' | 'busy' | 'listening' | 'error' | 'saved' | 'unsupported'>('idle');
  const [practice, setPractice] = useState('');
  const [recognized, setRecognized] = useState('');
  const [retry, setRetry] = useState<{ passageId: string; attemptId: string; transcript: string }>();
  const session = useRef<Recognition | null>(null);

  useEffect(() => {
    let active = true;
    api<ReadingCoachView>(path).then(d => {
      if (active) { setData(d); setDraft(d.passage?.text ?? ''); }
    }, () => { if (active) setStatus('error'); });
    return () => {
      active = false;
      if (session.current) {
        session.current.onend = null; session.current.onerror = null; session.current.abort(); session.current = null;
      }
    };
  }, [path]);

  async function publish() {
    setStatus('busy');
    try {
      await api(path, 'POST', { text: draft });
      setData(await api(path));
      setStatus('saved');
    } catch { setStatus('error'); }
  }

  async function submit(body: NonNullable<typeof retry>) {
    setStatus('busy');
    setRetry(body);
    try {
      await api(path + '/attempts', 'POST', body);
      setData(await api(path));
      setRetry(undefined);
      setStatus('idle');
    } catch { setStatus('error'); }
  }

  function listen(word = '') {
    if (session.current || status === 'busy' || !data?.passage || !data.attemptId) return;
    const browser = window as Window & { SpeechRecognition?: Constructor; webkitSpeechRecognition?: Constructor };
    const Recognizer = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognizer) { setStatus('unsupported'); return; }
    const engine = new Recognizer();
    session.current = engine;
    engine.lang = 'en-US';
    engine.continuous = !word;
    engine.interimResults = false;
    const results = new Map<number, string>();
    let failed = false;
    setPractice(word);
    setRecognized('');
    engine.onresult = e => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) results.set(i, e.results[i][0].transcript);
    };
    engine.onerror = () => { failed = true; setStatus('error'); };
    engine.onend = () => {
      session.current = null;
      const transcript = [...results.values()].join(' ').trim();
      if (failed || !transcript) { setStatus('error'); return; }
      if (word) { setRecognized(transcript); setStatus('idle'); return; }
      void submit({ passageId: data.passage!.id, attemptId: data.attemptId!, transcript });
    };
    try { engine.start(); setStatus('listening'); } catch { session.current = null; setStatus('error'); }
  }

  if (teacher) return <details className="adaptive-row">
    <summary>{t.title}</summary>
    {!readOnly && <label>{t.passage}<textarea lang="en" dir="ltr" value={draft} maxLength={2400} onChange={e => setDraft(e.target.value)} /></label>}
    {!readOnly && <><p>{t.revision}</p><button className="button" disabled={!data || status === 'busy' || englishWords(draft).length < 3}
      onClick={() => void publish()}>{t.publish}</button></>}
    {status === 'saved' && <p role="status">{t.published}</p>}
    {status === 'error' && <p role="alert">{t.error}</p>}
    {!!data?.learners?.length && <><h4>{t.review}</h4><p>{t.estimate}</p>
      {data.learners.map(l => <p key={l.id}>{l.name} · {t.match} {l.attempt.matched}/{l.attempt.total} · {l.attempt.words.map(w =>
        w.word + ' (' + (w.heard ?? t.missing) + ')').join(', ')}</p>)}</>}
  </details>;

  if (!data?.passage) return status === 'error' ? <p role="alert">{t.error}</p> : null;
  const last = data.attempts[0];
  const list = [...new Set(last?.words.map(w => w.word) ?? [])];
  return <section className="adaptive-stack">
    <h3>{t.title}</h3><p lang="en" dir="ltr">{data.passage.text}</p><p>{t.privacy}</p>
    {status === 'listening' ? <button className="button" onClick={() => session.current?.stop()}>{t.stop}</button>
      : <button className="button" disabled={status === 'busy' || !!retry} onClick={() => listen()}>{t.read}</button>}
    {status === 'unsupported' && <p role="status">{t.unsupported}</p>}
    {status === 'error' && <p role="alert">{t.error} {retry && <button className="button secondary" onClick={() => void submit(retry)}>{t.retry}</button>}</p>}
    {!!list.length && <><h4>{t.words}</h4>
      {list.map(word => <button key={word} className="button secondary" disabled={status === 'busy' || status === 'listening' || !!retry}
        onClick={() => listen(word)}>{t.say} · <bdi lang="en">{word}</bdi></button>)}</>}
    {practice && recognized && <p role="status">{t.heard}: <bdi lang="en">{recognized}</bdi> · {englishWords(recognized).includes(practice) ? t.match : t.again}</p>}
    {!!data.attempts.length && <><h4>{t.history}</h4><p>{t.estimate}</p>
      {data.attempts.map(a => <p key={a.id}>{new Date(a.date).toLocaleString(ar ? 'ar' : 'en')} · {t.match} {a.matched}/{a.total}</p>)}</>}
  </section>;
}
