'use client';

import { useEffect, useRef, useState } from 'react';
import { EXPERIMENT_REFERENCE, EXPERIMENTS, experimentCopy, experimentNumber, experimentPlot, experimentValue, labCopy,
  type ExperimentDefinition, type ExperimentKind, type ExperimentResult, type ExperimentSetting, type ExperimentView } from '@wasl/shared';
import { api } from '@/lib/connected/http';

function Plot({ kind, setting, label }: { kind: ExperimentKind; setting: ExperimentSetting; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const p = experimentPlot(kind, setting, el.width, el.height);
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.strokeStyle = '#304567'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(p.left, p.top); ctx.lineTo(p.left, p.bottom); ctx.lineTo(p.right, p.bottom); ctx.stroke();
    ctx.fillStyle = '#304567'; ctx.font = '14px system-ui';
    ctx.fillText('0', 15, p.bottom); ctx.fillText(String(p.max), 5, p.top + 7); ctx.fillText('10', p.right - 14, p.bottom + 20);
    ctx.strokeStyle = '#245dc1'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(p.origin.x, p.origin.y); ctx.lineTo(p.end.x, p.end.y); ctx.stroke();
    ctx.fillStyle = '#a33b12'; ctx.beginPath(); ctx.arc(p.current.x, p.current.y, 6, 0, 2 * Math.PI); ctx.fill();
  }, [kind, setting]);
  return <canvas ref={ref} width={500} height={220} role="img" aria-label={label} style={{ width: '100%', maxWidth: 500 }} />;
}

function Report({ result, kind, ar }: { result: ExperimentResult; kind: ExperimentKind; ar: boolean }) {
  const t = labCopy(ar), fields = experimentCopy(kind, ar);
  return <div className="adaptive-stack">
    <p>{t.prediction} {result.prediction} · {t.reference} {experimentNumber(result.reference)}</p>
    <ul>{result.observations.map((s, i) => <li key={i}>{fields.input} {s.input} · {fields.factor} {s.factor} · {fields.output} {experimentNumber(result.values[i])}</li>)}</ul>
    <p>{result.explanation}</p>
  </div>;
}

function RunExperiment({ definition, result, ar, endpoint, onSubmit }: {
  definition: ExperimentDefinition; result?: ExperimentResult; ar: boolean; endpoint: string; onSubmit: (result: ExperimentResult) => void;
}) {
  const t = labCopy(ar), fields = experimentCopy(definition.kind, ar);
  const [prediction, setPrediction] = useState('');
  const [started, start] = useState(false);
  const [setting, setSetting] = useState(EXPERIMENT_REFERENCE);
  const [observations, setObservations] = useState<ExperimentSetting[]>([]);
  const [explanation, setExplanation] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const valid = /^-?\d+(?:\.\d{1,3})?$/.test(prediction.trim()) && Math.abs(Number(prediction)) <= 1000;
  const duplicate = observations.some(p => p.input === setting.input && p.factor === setting.factor);
  const value = experimentNumber(experimentValue(definition.kind, setting));
  async function submit() {
    setBusy(true); setFailed(false);
    try {
      onSubmit(await api<ExperimentResult>(endpoint, 'POST', { experimentId: definition.id, prediction: Number(prediction), observations, explanation }));
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <section className="adaptive-stack">
    <h3>{fields.name}</h3>
    {definition.instruction && <p>{definition.instruction}</p>}
    <bdi>{fields.formula}</bdi>
    {result ? <><p role="status">{t.submitted}</p><Report result={result} kind={definition.kind} ar={ar} /></>
      : !started ? <>
        <p>{fields.input} {EXPERIMENT_REFERENCE.input} · {fields.factor} {EXPERIMENT_REFERENCE.factor}</p>
        <label>{t.predict}<input inputMode="decimal" value={prediction} onChange={e => setPrediction(e.target.value)} /></label>
        <button className="button" disabled={!valid} onClick={() => start(true)}>{t.lock}</button>
      </> : <>
        <label>{fields.input} <span aria-hidden="true">{setting.input}</span><input type="range" min={0} max={10} value={setting.input}
          onChange={e => setSetting(s => ({ ...s, input: Number(e.target.value) }))} /></label>
        <label>{fields.factor} <span aria-hidden="true">{setting.factor}</span><input type="range" min={1} max={5} value={setting.factor}
          onChange={e => setSetting(s => ({ ...s, factor: Number(e.target.value) }))} /></label>
        <Plot kind={definition.kind} setting={setting} label={fields.output + ' ' + value} />
        <p aria-live="polite">{fields.output} · {value}</p>
        <button className="button secondary" disabled={duplicate || observations.length >= 10 || busy}
          onClick={() => setObservations(rows => [...rows, setting])}>{t.record}</button>
        {duplicate && <p>{t.duplicate}</p>}
        {!!observations.length && <ol>{observations.map(p => <li key={p.input + ':' + p.factor}>{fields.input} {p.input} · {fields.factor} {p.factor} · {fields.output} {experimentNumber(experimentValue(definition.kind, p))}</li>)}</ol>}
        <label>{t.explain}<textarea maxLength={1500} value={explanation} onChange={e => setExplanation(e.target.value)} /></label>
        <button className="button" disabled={busy || observations.length < 2 || !explanation.trim()} onClick={() => void submit()}>{t.submit}</button>
        {failed && <p role="alert">{t.error}</p>}
      </>}
  </section>;
}

export function LessonExperiment({ lessonId, ar, teacher = false, readOnly = false }: { lessonId: string; ar: boolean; teacher?: boolean; readOnly?: boolean }) {
  const t = labCopy(ar);
  const path = 'lessons/' + lessonId + '/experiment';
  const [view, setView] = useState<ExperimentView>();
  const [kind, setKind] = useState<ExperimentKind>('line');
  const [instruction, setInstruction] = useState('');
  const [status, setStatus] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle');
  useEffect(() => {
    let active = true;
    api<ExperimentView>(path).then(data => {
      if (!active) return;
      setView(data); setKind(data.experiment?.kind ?? 'line'); setInstruction(data.experiment?.instruction ?? '');
    }, () => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [path]);
  async function publish() {
    setStatus('busy');
    try { await api(path, 'POST', { kind, instruction }); setView(await api(path)); setStatus('saved'); }
    catch { setStatus('error'); }
  }
  if (teacher) return <details className="adaptive-row">
    <summary>{t.title}</summary>
    {!readOnly && <fieldset className="adaptive-stack" disabled={!view || status === 'busy'}>
      <label>{t.template}<select value={kind} onChange={e => setKind(e.target.value as ExperimentKind)}>
        {EXPERIMENTS.map(k => <option key={k} value={k}>{experimentCopy(k, ar).name}</option>)}</select></label>
      <label>{t.instruction}<textarea value={instruction} maxLength={1200} onChange={e => setInstruction(e.target.value)} /></label>
      {view?.experiment && <p>{t.version}</p>}
      <button className="button" onClick={() => void publish()}>{t.publish}</button>
    </fieldset>}
    {status === 'saved' && <p role="status">{t.published}</p>}
    {status === 'error' && <p role="alert">{t.error}</p>}
    {view?.experiment && !!view.learners?.length && <section><h4>{t.results}</h4>
      {view.learners.map(l => <details key={l.id}><summary>{l.name}</summary>
        <Report result={l.result} kind={view.experiment!.kind} ar={ar} /></details>)}</section>}
  </details>;
  if (!view?.experiment) return status === 'error' ? <p role="alert">{t.error}</p> : null;
  return <RunExperiment key={view.experiment.id} definition={view.experiment} ar={ar} result={view.result} endpoint={path + '/attempts'}
    onSubmit={result => setView({ ...view, result })} />;
}
