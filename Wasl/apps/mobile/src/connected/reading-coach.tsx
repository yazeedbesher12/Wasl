import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { ExpoSpeechRecognitionModule as speech, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { englishWords, readingCopy, type ReadingCoachView } from '@wasl/shared';
import { Button, Field, Txt } from '../ui';
import { useConnected } from './context';

export function NativeReadingCoach({ lessonId }: { lessonId: string }) {
  const { api, ar, role } = useConnected();
  const t = readingCopy(ar);
  const path = 'lessons/' + lessonId + '/reading-coach';
  const [data, setData] = useState<ReadingCoachView>();
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'busy' | 'listening' | 'error' | 'saved' | 'unsupported'>('idle');
  const [practice, setPractice] = useState('');
  const [recognized, setRecognized] = useState('');
  const [retry, setRetry] = useState<{ passageId: string; attemptId: string; transcript: string }>();
  const reading = useRef<{ word: string; results: string[]; passageId: string; attemptId: string } | null>(null);
  useEffect(() => {
    let active = true;
    api.call<ReadingCoachView>(path).then(d => {
      if (active) { setData(d); setDraft(d.passage?.text ?? ''); }
    }, () => { if (active) setStatus('error'); });
    return () => {
      active = false;
      if (reading.current) { reading.current = null; speech.abort(); }
    };
  }, [api, path]);

  async function submit(body: NonNullable<typeof retry>) {
    setStatus('busy');
    setRetry(body);
    try {
      await api.call(path + '/attempts', 'POST', body);
      setData(await api.call(path));
      setRetry(undefined);
      setStatus('idle');
    } catch { setStatus('error'); }
  }

  useSpeechRecognitionEvent('result', e => {
    if (reading.current && e.isFinal && e.results[0]?.transcript) reading.current.results.push(e.results[0].transcript);
  });
  useSpeechRecognitionEvent('error', () => {
    if (reading.current) { reading.current = null; setStatus('error'); }
  });
  useSpeechRecognitionEvent('end', () => {
    const active = reading.current;
    if (!active) return;
    reading.current = null;
    const transcript = active.results.join(' ').trim();
    if (!transcript) { setStatus('error'); return; }
    if (active.word) { setRecognized(transcript); setStatus('idle'); return; }
    void submit({ passageId: active.passageId, attemptId: active.attemptId, transcript });
  });

  async function listen(word = '') {
    if (reading.current || status === 'busy' || !data?.passage || !data.attemptId) return;
    setStatus('busy');
    try {
      if (!speech.isRecognitionAvailable()) { setStatus('unsupported'); return; }
      const permission = await speech.requestPermissionsAsync();
      if (!permission.granted) { setStatus('error'); return; }
      setPractice(word);
      setRecognized('');
      reading.current = { word, results: [], passageId: data.passage.id, attemptId: data.attemptId };
      speech.start({ lang: 'en-US', interimResults: false, continuous: !word, maxAlternatives: 1 });
      setStatus('listening');
    } catch { reading.current = null; setStatus('error'); }
  }

  async function publish() {
    setStatus('busy');
    try {
      await api.call(path, 'POST', { text: draft });
      setData(await api.call(path));
      setStatus('saved');
    } catch { setStatus('error'); }
  }
  if (role === 'TEACHER') return <View style={{ gap: 8 }}>
    <Button secondary onPress={() => setOpen(!open)}>{t.title}</Button>
    {open && <>
      <Field label={t.passage} value={draft} multiline maxLength={2400} onChangeText={setDraft} />
      <Txt>{t.revision}</Txt>
      <Button disabled={!data || status === 'busy' || englishWords(draft).length < 3} onPress={() => void publish()}>{t.publish}</Button>
      {status === 'saved' && <Txt>{t.published}</Txt>}{status === 'error' && <Txt>{t.error}</Txt>}
      {!!data?.learners?.length && <><Txt title>{t.review}</Txt><Txt>{t.estimate}</Txt>
        {data.learners.map(l => <Txt key={l.id}>{l.name + ' · ' + t.match + ' ' + l.attempt.matched + '/' + l.attempt.total +
          ' · ' + l.attempt.words.map(w => w.word + ' (' + (w.heard ?? t.missing) + ')').join(', ')}</Txt>)}</>}
    </>}
  </View>;
  if (!data?.passage) return status === 'error' ? <Txt>{t.error}</Txt> : null;
  const words = [...new Set(data.attempts[0]?.words.map(w => w.word) ?? [])];
  return <View style={{ gap: 8 }}>
    <Txt title>{t.title}</Txt><Txt style={{ writingDirection: 'ltr', textAlign: 'left' }}>{data.passage.text}</Txt><Txt>{t.privacy}</Txt>
    {status === 'listening' ? <Button onPress={() => speech.stop()}>{t.stop}</Button>
      : <Button disabled={status === 'busy' || !!retry} onPress={() => void listen()}>{t.read}</Button>}
    {status === 'unsupported' && <Txt>{t.unsupported}</Txt>}
    {status === 'error' && <><Txt>{t.error}</Txt>{retry && <Button secondary onPress={() => void submit(retry)}>{t.retry}</Button>}</>}
    {!!words.length && <><Txt title>{t.words}</Txt>{words.map(word => <Button key={word} secondary
      disabled={status === 'busy' || status === 'listening' || !!retry} onPress={() => void listen(word)}>{t.say + ' · ' + word}</Button>)}</>}
    {practice && recognized && <Txt>{t.heard + ': ' + recognized + ' · ' + (englishWords(recognized).includes(practice) ? t.match : t.again)}</Txt>}
    {!!data.attempts.length && <><Txt title>{t.history}</Txt><Txt>{t.estimate}</Txt>
      {data.attempts.map(a => <Txt key={a.id}>{new Date(a.date).toLocaleString(ar ? 'ar' : 'en') + ' · ' + t.match + ' ' + a.matched + '/' + a.total}</Txt>)}</>}
  </View>;
}
