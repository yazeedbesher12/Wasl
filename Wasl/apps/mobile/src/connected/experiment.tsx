import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { EXPERIMENT_REFERENCE, EXPERIMENTS, experimentCopy, experimentNumber, experimentPlot, experimentValue, labCopy,
  type ExperimentDefinition, type ExperimentKind, type ExperimentResult, type ExperimentSetting, type ExperimentView } from '@wasl/shared';
import { Button, Card, Field, Select, Txt } from '../ui';
import { useConnected } from './context';

function Plot({ kind, setting, label }: { kind: ExperimentKind; setting: ExperimentSetting; label: string }) {
  const [width, setWidth] = useState(0);
  const p = experimentPlot(kind, setting, width, 160);
  const dx = p.end.x - p.origin.x, dy = p.end.y - p.origin.y, length = Math.hypot(dx, dy);
  return <View accessible accessibilityLabel={label} onLayout={e => setWidth(e.nativeEvent.layout.width)}
    style={{ height: 160, backgroundColor: '#f5f8ff', direction: 'ltr' }}>
    {width > 50 && <>
      <View style={{ position: 'absolute', left: p.left, top: p.top, width: 1, height: p.bottom - p.top, backgroundColor: '#304567' }} />
      <View style={{ position: 'absolute', left: p.left, top: p.bottom, width: p.right - p.left, height: 1, backgroundColor: '#304567' }} />
      <View style={{ position: 'absolute', left: (p.origin.x + p.end.x - length) / 2, top: (p.origin.y + p.end.y) / 2,
        width: length, height: 3, backgroundColor: '#245dc1', transform: [{ rotate: Math.atan2(dy, dx) + 'rad' }] }} />
      <View style={{ position: 'absolute', left: p.current.x - 5, top: p.current.y - 5, width: 10, height: 10, borderRadius: 5, backgroundColor: '#a33b12' }} />
      <Txt style={{ position: 'absolute', left: 4, top: p.top }}>{p.max}</Txt>
      <Txt style={{ position: 'absolute', left: 11, top: p.bottom }}>0</Txt>
      <Txt style={{ position: 'absolute', left: p.right - 16, top: p.bottom }}>10</Txt>
    </>}
  </View>;
}

function Report({ result, kind }: { result: ExperimentResult; kind: ExperimentKind }) {
  const { ar } = useConnected();
  const t = labCopy(ar), f = experimentCopy(kind, ar);
  return <View style={{ gap: 7 }}>
    <Txt>{t.prediction + ' ' + result.prediction + ' · ' + t.reference + ' ' + experimentNumber(result.reference)}</Txt>
    {result.observations.map((p, i) => <Txt key={i}>{f.input + ' ' + p.input + ' · ' + f.factor + ' ' + p.factor + ' · ' + f.output + ' ' + experimentNumber(result.values[i])}</Txt>)}
    <Txt>{result.explanation}</Txt>
  </View>;
}

function Run({ definition, result, path, saved }: {
  definition: ExperimentDefinition; result?: ExperimentResult; path: string; saved: (r: ExperimentResult) => void;
}) {
  const { ar, api } = useConnected();
  const t = labCopy(ar), f = experimentCopy(definition.kind, ar);
  const [prediction, setPrediction] = useState('');
  const [started, start] = useState(false);
  const [setting, setSetting] = useState(EXPERIMENT_REFERENCE);
  const [observations, setObservations] = useState<ExperimentSetting[]>([]);
  const [explanation, setExplanation] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const valid = /^-?\d+(?:\.\d{1,3})?$/.test(prediction.trim()) && Math.abs(Number(prediction)) <= 1000;
  const value = experimentNumber(experimentValue(definition.kind, setting));
  const duplicate = observations.some(p => p.input === setting.input && p.factor === setting.factor);

  async function submit() {
    setBusy(true); setFailed(false);
    try {
      saved(await api.call<ExperimentResult>(path + '/attempts', 'POST', { experimentId: definition.id,
        prediction: Number(prediction), observations, explanation }));
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <View style={{ gap: 8 }}>
    <Txt title>{f.name}</Txt>{definition.instruction && <Txt>{definition.instruction}</Txt>}<Txt>{f.formula}</Txt>
    {result ? <><Txt>{t.submitted}</Txt><Report result={result} kind={definition.kind} /></>
      : !started ? <>
        <Txt>{f.input + ' ' + EXPERIMENT_REFERENCE.input + ' · ' + f.factor + ' ' + EXPERIMENT_REFERENCE.factor}</Txt>
        <Field label={t.predict} keyboardType="decimal-pad" value={prediction} onChangeText={setPrediction} />
        <Button disabled={!valid} onPress={() => start(true)}>{t.lock}</Button>
      </> : <>
        <Select label={f.input} value={String(setting.input)} onChange={v => setSetting(p => ({ ...p, input: Number(v) }))}
          options={Array.from({ length: 11 }, (_, n) => ({ value: String(n), label: String(n) }))} />
        <Select label={f.factor} value={String(setting.factor)} onChange={v => setSetting(p => ({ ...p, factor: Number(v) }))}
          options={[1, 2, 3, 4, 5].map(n => ({ value: String(n), label: String(n) }))} />
        <Plot kind={definition.kind} setting={setting} label={f.output + ' ' + value} />
        <Txt accessibilityLiveRegion="polite">{f.output + ' · ' + value}</Txt>
        <Button secondary disabled={duplicate || observations.length >= 10 || busy}
          onPress={() => setObservations(rows => [...rows, setting])}>{t.record}</Button>
        {duplicate && <Txt>{t.duplicate}</Txt>}
        {observations.map(p => <Txt key={p.input + ':' + p.factor}>{f.input + ' ' + p.input + ' · ' + f.factor + ' ' + p.factor + ' · ' + f.output + ' ' + experimentNumber(experimentValue(definition.kind, p))}</Txt>)}
        <Field label={t.explain} multiline maxLength={1500} value={explanation} onChangeText={setExplanation} />
        <Button disabled={busy || observations.length < 2 || !explanation.trim()} onPress={() => void submit()}>{t.submit}</Button>
        {failed && <Txt accessibilityRole="alert">{t.error}</Txt>}
      </>}
  </View>;
}

export function NativeLessonExperiment({ lessonId }: { lessonId: string }) {
  const { ar, api, role } = useConnected();
  const t = labCopy(ar);
  const path = 'lessons/' + lessonId + '/experiment';
  const [view, setView] = useState<ExperimentView>();
  const [kind, setKind] = useState<ExperimentKind>('line');
  const [instruction, setInstruction] = useState('');
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle');
  useEffect(() => {
    let active = true;
    api.call<ExperimentView>(path).then(data => {
      if (!active) return;
      setView(data); setKind(data.experiment?.kind ?? 'line'); setInstruction(data.experiment?.instruction ?? '');
    }, () => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [path, api]);
  async function publish() {
    setStatus('busy');
    try { await api.call(path, 'POST', { kind, instruction }); setView(await api.call(path)); setStatus('saved'); }
    catch { setStatus('error'); }
  }
  if (role === 'TEACHER') return <View style={{ gap: 8 }}><Button secondary onPress={() => setOpen(!open)}>{t.title}</Button>
    {open && <>
      <Select label={t.template} value={kind} onChange={v => setKind(v as ExperimentKind)}
        options={EXPERIMENTS.map(k => ({ value: k, label: experimentCopy(k, ar).name }))} />
      <Field label={t.instruction} value={instruction} onChangeText={setInstruction} maxLength={1200} multiline />
      {view?.experiment && <Txt>{t.version}</Txt>}
      <Button disabled={!view || status === 'busy'} onPress={() => void publish()}>{t.publish}</Button>
      {status === 'saved' && <Txt>{t.published}</Txt>}
      {status === 'error' && <Txt accessibilityRole="alert">{t.error}</Txt>}
      {!!view?.learners?.length && <Txt title>{t.results}</Txt>}
      {view?.learners?.map(row => <Card key={row.id}><Txt title>{row.name}</Txt><Report result={row.result} kind={view.experiment!.kind} /></Card>)}
    </>}
  </View>;
  if (!view?.experiment) return status === 'error' ? <Txt accessibilityRole="alert">{t.error}</Txt> : null;
  return <Run key={view.experiment.id} definition={view.experiment} result={view.result} path={path} saved={result => setView({ ...view, result })} />;
}
