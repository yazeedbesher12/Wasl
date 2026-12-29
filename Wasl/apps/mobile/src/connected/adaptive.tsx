import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { adaptiveCopy, explain, misconceptionForm, misconceptionCopy, newSetup, setupForm, type AdaptiveHome, type SetupField } from '@wasl/shared';
import { Button, Card, Field, Select, Txt } from '../ui';
import { NativeMisconceptions } from './misconceptions';
import { NativeAssignedSupport, NativeSupportGroups } from './groups';
import { NativeSpacedReview } from './review';
import { NativeCoaching } from './coaching';
import { useConnected } from './context';

export function NativeAdaptive() {
  const { child, role, ar, api, go } = useConnected();
  const t = adaptiveCopy(ar);
  const path = role === 'PARENT' && child ? 'adaptive/children/' + child.student.id + '?schoolId=' + child.school.id : 'adaptive';
  const [home, setHome] = useState<AdaptiveHome>();
  const [draft, setDraft] = useState(newSetup);
  const [editing, edit] = useState(false);
  const [busy, setBusy] = useState(true);
  const [failed, fail] = useState(false);
  const [revision, reload] = useState(0);
  useEffect(() => {
    let active = true;
    api.call<AdaptiveHome>(path).then(data => { if (active) setHome(data); }, () => { if (active) fail(true); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [api, path, revision]);
  function refresh() { fail(false); setBusy(true); reload(v => v + 1); }
  async function act(route: string, body: object) {
    if (busy || failed) return;
    setBusy(true);
    try {
      await api.call(route, 'POST', body);
      if (route === 'adaptive') { edit(false); setDraft(newSetup()); }
      refresh();
    } catch { fail(true); setBusy(false); }
  }
  const patterns = misconceptionForm(home?.catalog ?? [], draft, ar);
  const mt = misconceptionCopy(ar);
  const form = setupForm(home?.catalog ?? [], draft, ar);
  const field = (f: SetupField) => f.options
    ? <Select key={f.label} label={f.label} value={f.value} options={f.options} onChange={v => setDraft(f.change(v))} />
    : <Field key={f.label} label={f.label} value={f.value} keyboardType={f.numeric ? 'number-pad' : 'default'}
        maxLength={f.numeric ? 2 : 300} onChangeText={v => setDraft(f.change(v))} />;
  return <>
    {role === 'TEACHER' && home?.catalog && <NativeSupportGroups catalog={home.catalog} />}
    {role === 'STUDENT' && <NativeAssignedSupport />}
    <NativeSpacedReview />
    <Card>
      <Txt title>{t.title}</Txt><Txt muted>{t.info}</Txt>
      {busy && <Txt accessibilityLiveRegion="polite">{t.working}</Txt>}
      {failed && <><Txt>{t.failed}</Txt><Button onPress={refresh}>{t.retry}</Button></>}
      {home?.catalog && <>
        <Button onPress={() => edit(!editing)}>{editing ? t.close : t.create}</Button>
        {editing && <View style={{ gap: 10 }}>
          <Txt muted>{form.guidance}</Txt>{form.fields.map(field)}
          <Txt>{form.targetLabel}</Txt>
          {form.targets.map(s => <Button key={s.id} secondary={!s.selected} onPress={() => setDraft(s.toggle())}>{(s.selected ? '✓ ' : '') + s.label}</Button>)}
          <Txt title>{mt.configure}</Txt><Txt muted>{mt.configureInfo}</Txt>
          {patterns.rows.map(m => <View key={m.id} style={{gap: 8}}>
            {m.fields.map(field)}<Button secondary onPress={() => setDraft(m.remove())}>{mt.remove}</Button>
          </View>)}
          <Button disabled={!patterns.canAdd || busy} secondary onPress={() => setDraft(patterns.add())}>{mt.add}</Button>
          <Txt>{form.poolLabel}</Txt>
          {form.questions.map(q => <View key={q.id} style={{ gap: 8 }}>
            <Button secondary={!q.selected} onPress={() => setDraft(q.toggle())}>{(q.selected ? '✓ ' : '') + q.label}</Button>
            {q.controls.map(field)}
          </View>)}
          {!!form.warning && <Txt>{form.warning}</Txt>}
          <Button disabled={!form.valid || busy || failed} onPress={() => void act('adaptive', draft)}>{t.publish}</Button>
        </View>}
      </>}
      {home && !home.activities.length && <Txt muted>{t.empty}</Txt>}
    </Card>
    {home?.activities.map(a => <Card key={a.id}>
      <Txt title>{a.title}</Txt><Txt muted>{t[a.mode]} · {a.limit}</Txt>
      {role === 'STUDENT' && !a.progress.length && <Button disabled={busy || failed} onPress={() => void act('adaptive/' + a.id + '/start', {})}>{t.start}</Button>}
      {a.progress.map((p, index) => <View key={index} style={{ gap: 12 }}>
        <Txt>{p.student} · {t.saved} {p.answered}/{a.limit}</Txt>
        {p.current && <View style={{ gap: 10 }} key={p.current.id}>
          <Txt title>{p.current.text}</Txt>
          {p.current.options.map(o => <Button key={o.id} secondary disabled={busy || failed}
            onPress={() => void act('adaptive/' + a.id + '/answer', { questionId: p.current!.id, optionId: o.id })}>{o.text}</Button>)}
          {p.current.hint ? <Txt>{p.current.hint}</Txt> : p.current.canHelp && <Button disabled={busy || failed}
            onPress={() => void act('adaptive/' + a.id + '/help', { questionId: p.current!.id })}>{t.hint}</Button>}
        </View>}
        <NativeMisconceptions progress={p} disabled={busy || failed} teacher={role === 'TEACHER'}
          send={(route, body) => void act('adaptive/' + a.id + '/' + route, body)}
          review={(sessionId, body) => void act('adaptive/' + sessionId + '/misconceptions/review', body)} />
        <NativeCoaching progress={p} disabled={busy || failed} send={(route, body) => void act('adaptive/' + a.id + '/' + route, body)} />
        {p.stop && <Txt>{t[p.stop]}</Txt>}
        {p.report?.map(r => {
          const copy = explain(r, ar);
          return <View key={r.skill.id} style={{ gap: 8 }}>
            <Txt title>{t.skill(r.skill)}</Txt><Txt>{copy.label}</Txt><Txt muted>{copy.counts}</Txt><Txt>{copy.reason}</Txt>
            {r.lessons.map(l => <Button secondary key={l.id} onPress={() => void go({ page: 'lessons', id: l.id })}>{t.lesson + ' · ' + l.title}</Button>)}
          </View>;
        })}
      </View>)}
    </Card>)}
  </>;
}
