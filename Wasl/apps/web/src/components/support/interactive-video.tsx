'use client';

import { useEffect, useRef, useState } from 'react';
import { newVideoCheckpoint, videoCopy, videoReady, type TeacherVideo, type VideoQuestion, type VideoSetup, type VideoState } from '@wasl/shared';
import { api } from '@/lib/connected/http';

export function InteractiveVideo({ lessonId, ar, teacher = false, readOnly = false }: { lessonId: string; ar: boolean; teacher?: boolean; readOnly?: boolean }) {
  const [view, setView] = useState<VideoState | TeacherVideo | null>();
  const [revision, reload] = useState(0);
  const [failed, setFailed] = useState(false);
  const path = 'lessons/' + lessonId + '/video';
  const t = videoCopy(ar);
  useEffect(() => {
    let active = true;
    api<{ video: VideoState | TeacherVideo | null }>(path).then(
      result => { if (active) setView(result.video); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [path, revision]);
  if (failed) return <p role="alert">{t.failure} <button className="button secondary" onClick={() => { setFailed(false); reload(x => x + 1); }}>{t.reload}</button></p>;
  if (!view) return null;
  return 'learners' in view
    ? <VideoEditor ar={ar} data={view} readOnly={readOnly} path={path} refresh={() => reload(x => x + 1)} />
    : !teacher && <VideoPlayer ar={ar} initial={view} path={path} reload={() => { setView(undefined); reload(x => x + 1); }} />;
}

function QuestionEditor({ ar, value, update }: { ar: boolean; value: VideoQuestion; update: (q: VideoQuestion) => void }) {
  const t = videoCopy(ar);
  return <div className="adaptive-stack">
    <label>{t.prompt}<input maxLength={500} value={value.prompt} onChange={e => update({ ...value, prompt: e.target.value })} /></label>
    {value.options.map((option, i) => <label key={i}>{t.choice} {i + 1}
      <input maxLength={200} value={option} onChange={e => update({ ...value, options: value.options.map((o, j) => j === i ? e.target.value : o) })} />
    </label>)}
    <label>{t.right}<select value={value.correct} onChange={e => update({ ...value, correct: Number(e.target.value) })}>
      {value.options.map((_, i) => <option value={i} key={i}>{t.choice} {i + 1}</option>)}
    </select></label>
  </div>;
}

function VideoEditor({ ar, data, path, refresh, readOnly }: { ar: boolean; data: TeacherVideo; path: string; refresh: () => void; readOnly: boolean }) {
  const t = videoCopy(ar);
  const [draft, setDraft] = useState<VideoSetup>(data.setup ?? { url: '', checkpoints: [newVideoCheckpoint()] });
  const [status, setStatus] = useState<'idle' | 'busy' | 'saved' | 'failed'>('idle');
  const update = (next: VideoSetup) => { setDraft(next); setStatus('idle'); };
  async function save() {
    setStatus('busy');
    try { await api(path, 'POST', draft); setStatus('saved'); refresh(); }
    catch { setStatus('failed'); }
  }
  return <details className="adaptive-row">
    <summary>{t.expand}</summary>
    {!readOnly && <fieldset className="adaptive-stack" disabled={status === 'busy'}>
      <label>{t.url}<input type="url" maxLength={2048} value={draft.url} onChange={e => update({ ...draft, url: e.target.value })} /></label>
      {draft.checkpoints.map((point, i) => {
        const patch = (value: Partial<typeof point>) => update({ ...draft, checkpoints: draft.checkpoints.map((p, j) => j === i ? { ...p, ...value } : p) });
        return <fieldset key={i} className="adaptive-row">
          <label>{t.second}<input type="number" min={1} max={14400} value={point.second} onChange={e => patch({ second: Number(e.target.value) })} /></label>
          <QuestionEditor ar={ar} value={point.question} update={question => patch({ question })} />
          <label>{t.explanation}<textarea maxLength={1500} value={point.explanation} onChange={e => patch({ explanation: e.target.value })} /></label>
          <label>{t.clip}<input type="url" maxLength={2048} value={point.clipUrl ?? ''} onChange={e => patch({ clipUrl: e.target.value })} /></label>
          <strong>{t.practice}</strong>
          <QuestionEditor ar={ar} value={point.practice} update={practice => patch({ practice })} />
          <button className="button secondary" onClick={() => update({ ...draft, checkpoints: draft.checkpoints.filter((_, j) => i !== j) })}>{t.remove}</button>
        </fieldset>;
      })}
      <button className="button secondary" disabled={draft.checkpoints.length >= 20} onClick={() =>
        update({ ...draft, checkpoints: [...draft.checkpoints, newVideoCheckpoint(Math.max(0, ...draft.checkpoints.map(p => p.second)) + 30)] })}>{t.add}</button>
      {data.setup && <p>{t.editNotice}</p>}
      <button className="button" disabled={!videoReady(draft) || status === 'saved'} onClick={() => void save()}>{t.save}</button>
      {status === 'saved' && <p role="status">{t.saved}</p>}
      {status === 'failed' && <p role="alert">{t.failure}</p>}
    </fieldset>}
    {data.setup && <section className="adaptive-stack">
      <h3>{t.report}</h3>
      {data.points.map(p => <p key={p.second}>{p.second}s · {t.initial} {p.correct}/{p.answered} · {t.practice} {p.practiceCorrect}/{p.practiceAnswered}</p>)}
      {data.learners.map(l => <p key={l.id}>{l.name} · {t.correct} {l.correct}/{l.answered} · {l.complete ? t.viewed : t.notViewed}</p>)}
    </section>}
  </details>;
}

function VideoPlayer({ ar, initial, path, reload }: { ar: boolean; initial: VideoState; path: string; reload: () => void }) {
  const t = videoCopy(ar);
  const video = useRef<HTMLVideoElement>(null);
  const pending = useRef(false);
  const [view, setView] = useState(initial);
  const [gate, setGate] = useState(initial.point?.stage === 'practice');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const point = view.point;
  function checkTime(el: HTMLVideoElement) {
    if (!point || view.complete) return;
    if (gate || el.currentTime >= point.second) {
      el.pause();
      if (Math.abs(el.currentTime - point.second) > 0.05) el.currentTime = point.second;
      setGate(true);
    }
  }
  async function command(action: 'answer' | 'finish', payload: object) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const next = await api<VideoState>(path + '/' + action, 'POST', { version: view.version, ...payload });
      setView(next);
      setGate(next.point?.stage === 'practice');
    } catch { setError(t.failure); }
    finally { pending.current = false; setBusy(false); }
  }
  return <section className="adaptive-stack">
    <h3>{t.title}</h3>
    <p aria-live="polite">{t.progress} {view.answered}/{view.total}{view.complete && ' · ' + t.complete}</p>
    <video ref={video} src={view.url} controls={!gate} playsInline preload="metadata" style={{ width: '100%', maxHeight: 480 }}
      onLoadedMetadata={e => {
        const el = e.currentTarget;
        if (point && point.second > el.duration) setError(t.durationError);
        if (view.resumeAt <= el.duration) el.currentTime = view.resumeAt;
      }}
      onError={() => setError(t.mediaError)}
      onTimeUpdate={e => checkTime(e.currentTarget)} onSeeking={e => checkTime(e.currentTarget)} onPlay={e => checkTime(e.currentTarget)}
      onEnded={e => {
        if (point) {
          if (point.second > e.currentTarget.duration) setError(t.durationError);
          else checkTime(e.currentTarget);
        } else if (!view.complete) void command('finish', {});
      }} />
    {error && <p role="alert">{error} <button className="button secondary" onClick={reload}>{t.reload}</button></p>}
    {gate && point && <div className="adaptive-row">
      {point.explanation && <p>{point.explanation}</p>}
      {point.clipUrl && <video src={point.clipUrl} controls playsInline preload="none" style={{ width: '100%', maxHeight: 320 }} />}
      <h4>{point.stage === 'practice' && t.practice + ' · '}{point.question.prompt}</h4>
      {point.question.options.map((o, i) => <button className="button secondary" key={i} disabled={busy}
        onClick={() => void command('answer', { index: point.index, stage: point.stage, option: i })}>{o}</button>)}
    </div>}
    {!gate && view.feedback && !view.complete && <div role="status">
      <p>{view.feedback.correct ? t.correct : t.practiceIncorrect}</p>
      <button className="button secondary" disabled={busy} onClick={() => {
        const el = video.current;
        if (!el) return;
        if (!point && el.ended) void command('finish', {});
        else void el.play().catch(() => setError(t.mediaError));
      }}>{t.continue}</button>
    </div>}
  </section>;
}
