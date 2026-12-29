import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useEvent, useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { newVideoCheckpoint, videoCopy, videoReady, type TeacherVideo, type VideoQuestion, type VideoSetup, type VideoState } from '@wasl/shared';
import { Button, Card, Field, Select, Txt } from '../ui';
import { useConnected } from './context';

export function NativeInteractiveVideo({ lessonId }: { lessonId: string }) {
  const { api, ar } = useConnected();
  const path = 'lessons/' + lessonId + '/video';
  const [data, setData] = useState<VideoState | TeacherVideo | null>();
  const [failed, setFailed] = useState(false);
  const [revision, reload] = useState(0);
  const t = videoCopy(ar);
  useEffect(() => {
    let active = true;
    api.call<{ video: VideoState | TeacherVideo | null }>(path).then(
      result => { if (active) setData(result.video); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [api, path, revision]);
  if (failed) return <><Txt>{t.failure}</Txt><Button secondary onPress={() => { setFailed(false); reload(x => x + 1); }}>{t.reload}</Button></>;
  if (!data) return null;
  return 'learners' in data
    ? <NativeVideoEditor data={data} path={path} refresh={() => reload(x => x + 1)} />
    : <NativeVideoPlayer initial={data} path={path} reload={() => { setData(undefined); reload(x => x + 1); }} />;
}

function NativeQuestionEditor({ value, update }: { value: VideoQuestion; update: (q: VideoQuestion) => void }) {
  const { ar } = useConnected();
  const t = videoCopy(ar);
  return <View style={{ gap: 8 }}>
    <Field label={t.prompt} value={value.prompt} maxLength={500} onChangeText={prompt => update({ ...value, prompt })} />
    {value.options.map((option, i) => <Field key={i} label={t.choice + ' ' + (i + 1)} value={option} maxLength={200}
      onChangeText={text => update({ ...value, options: value.options.map((o, j) => i === j ? text : o) })} />)}
    <Select label={t.right} value={String(value.correct)} onChange={id => update({ ...value, correct: Number(id) })}
      options={value.options.map((_, i) => ({ value: String(i), label: t.choice + ' ' + (i + 1) }))} />
  </View>;
}

function NativeVideoEditor({ data, path, refresh }: { data: TeacherVideo; path: string; refresh: () => void }) {
  const { ar, api } = useConnected();
  const t = videoCopy(ar);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<VideoSetup>(data.setup ?? { url: '', checkpoints: [newVideoCheckpoint()] });
  const [status, setStatus] = useState<'idle' | 'busy' | 'saved' | 'failed'>('idle');
  const update = (next: VideoSetup) => { if (status !== 'busy') { setDraft(next); setStatus('idle'); } };
  async function save() {
    setStatus('busy');
    try { await api.call(path, 'POST', draft); setStatus('saved'); refresh(); }
    catch { setStatus('failed'); }
  }
  return <View style={{ gap: 10 }}>
    <Button secondary onPress={() => setOpen(!open)}>{t.expand}</Button>
    {open && <>
      <Field label={t.url} value={draft.url} maxLength={2048} autoCapitalize="none" onChangeText={url => update({ ...draft, url })} />
      {draft.checkpoints.map((point, i) => {
        const patch = (value: Partial<typeof point>) => update({ ...draft, checkpoints: draft.checkpoints.map((p, j) => j === i ? { ...p, ...value } : p) });
        return <Card key={i}>
          <Field label={t.second} keyboardType="number-pad" value={String(point.second || '')} onChangeText={v => patch({ second: Number(v) })} />
          <NativeQuestionEditor value={point.question} update={question => patch({ question })} />
          <Field label={t.explanation} value={point.explanation} multiline maxLength={1500} onChangeText={explanation => patch({ explanation })} />
          <Field label={t.clip} value={point.clipUrl ?? ''} maxLength={2048} autoCapitalize="none" onChangeText={clipUrl => patch({ clipUrl })} />
          <Txt title>{t.practice}</Txt><NativeQuestionEditor value={point.practice} update={practice => patch({ practice })} />
          <Button secondary onPress={() => update({ ...draft, checkpoints: draft.checkpoints.filter((_, j) => i !== j) })}>{t.remove}</Button>
        </Card>;
      })}
      <Button secondary disabled={draft.checkpoints.length >= 20} onPress={() =>
        update({ ...draft, checkpoints: [...draft.checkpoints, newVideoCheckpoint(Math.max(0, ...draft.checkpoints.map(p => p.second)) + 30)] })}>{t.add}</Button>
      {data.setup && <Txt>{t.editNotice}</Txt>}
      <Button disabled={!videoReady(draft) || status === 'busy' || status === 'saved'} onPress={() => void save()}>{t.save}</Button>
      {status === 'saved' && <Txt>{t.saved}</Txt>}
      {status === 'failed' && <Txt>{t.failure}</Txt>}
      {data.setup && <><Txt title>{t.report}</Txt>
        {data.points.map(p => <Txt key={p.second}>{p.second + 's · ' + t.initial + ' ' + p.correct + '/' + p.answered + ' · ' + t.practice + ' ' + p.practiceCorrect + '/' + p.practiceAnswered}</Txt>)}
        {data.learners.map(l => <Txt key={l.id}>{l.name + ' · ' + t.correct + ' ' + l.correct + '/' + l.answered + ' · ' + (l.complete ? t.viewed : t.notViewed)}</Txt>)}
      </>}
    </>}
  </View>;
}

function Clip({ url }: { url: string }) {
  const player = useVideoPlayer(url);
  return <VideoView player={player} nativeControls style={{ width: '100%', height: 180 }} />;
}

function NativeVideoPlayer({ initial, path, reload }: { initial: VideoState; path: string; reload: () => void }) {
  const { ar, api } = useConnected();
  const t = videoCopy(ar);
  const [view, setView] = useState(initial);
  const [gate, setGate] = useState(initial.point?.stage === 'practice');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const positioned = useRef(false);
  const player = useVideoPlayer(initial.url, p => { p.timeUpdateEventInterval = 0.15; });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const point = view.point;

  useEffect(() => {
    if (status !== 'readyToPlay' || positioned.current) return;
    positioned.current = true;
    if (initial.resumeAt > 0 && initial.resumeAt <= player.duration) player.currentTime = initial.resumeAt;
  }, [initial.resumeAt, player, status]);

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (point && !gate && !view.complete && currentTime >= point.second && player.duration >= point.second) {
      player.pause();
      player.currentTime = point.second;
      setGate(true);
    }
  });

  async function command(action: 'answer' | 'finish', payload: object) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const next = await api.call<VideoState>(path + '/' + action, 'POST', { version: view.version, ...payload });
      setView(next);
      setGate(next.point?.stage === 'practice');
    } catch { setError(t.failure); }
    finally { pending.current = false; setBusy(false); }
  }

  useEventListener(player, 'playToEnd', () => {
    if (point) {
      if (point.second > player.duration) setError(t.durationError);
      else setGate(true);
    } else if (!view.complete) void command('finish', {});
  });

  return <View style={{ gap: 10 }}>
    <Txt title>{t.title}</Txt><Txt>{t.progress + ' ' + view.answered + '/' + view.total + (view.complete ? ' · ' + t.complete : '')}</Txt>
    <VideoView player={player} nativeControls={false} allowsPictureInPicture={false} style={{ width: '100%', height: 220 }} />
    {(error || status === 'error') && <><Txt>{error || t.mediaError}</Txt><Button secondary onPress={reload}>{t.reload}</Button></>}
    {!gate && <Button disabled={busy || status !== 'readyToPlay'} onPress={() => {
      if (isPlaying) player.pause();
      else if (point && point.second > player.duration) setError(t.durationError);
      else if (!point && !view.complete && player.currentTime >= player.duration) void command('finish', {});
      else {
        if (view.complete && player.currentTime >= player.duration) player.currentTime = 0;
        player.play();
      }
    }}>{isPlaying ? (ar ? 'إيقاف مؤقت' : 'Pause') : view.resumeAt ? t.continue : t.start}</Button>}
    {gate && point && <>
      {point.explanation && <Txt>{point.explanation}</Txt>}
      {point.clipUrl && <Clip url={point.clipUrl} />}
      <Txt title>{(point.stage === 'practice' ? t.practice + ' · ' : '') + point.question.prompt}</Txt>
      {point.question.options.map((o, i) => <Button key={i} secondary disabled={busy}
        onPress={() => void command('answer', { index: point.index, stage: point.stage, option: i })}>{o}</Button>)}
    </>}
    {!gate && view.feedback && !view.complete && <Txt accessibilityLiveRegion="polite">{view.feedback.correct ? t.correct : t.practiceIncorrect}</Txt>}
  </View>;
}
