import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { reviewCopy, schoolCalendarDay, type ReviewHome } from '@wasl/shared';
import { Button, Card, Txt } from '../ui';
import { useConnected } from './context';
export function NativeSpacedReview() {
  const {ar, api, role, child, go} = useConnected();
  const [data, setData] = useState<ReviewHome>();
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const route = role === 'PARENT' && child ? 'review/children/' + child.student.id + '?schoolId=' + child.school.id : 'review';
  const t = reviewCopy(ar);
  const reload = () => {setFailed(false); setBusy(true); setVersion(v => v + 1);};
  useEffect(() => {let active = true; api.call<ReviewHome>(route).then(d => {if (active) setData(d);}, () => {if (active) setFailed(true);}).finally(() => {if (active) setBusy(false);}); return () => {active = false;};}, [api, route, version]);
  async function act(path: string, body: object) {if (busy) return; setBusy(true); try {await api.call(path, 'POST', body); reload();} catch {setFailed(true); setBusy(false);}}
  const disabled = busy || failed || data?.paused;
  const today = schoolCalendarDay(new Date());
  return <Card><Txt title>{t.title}</Txt><Txt>{t.info}</Txt>
    {failed && <Txt>{t.failed}</Txt>}<Button secondary disabled={busy} onPress={reload}>{t.retry}</Button>
    {data?.paused && <Txt>{t.paused}</Txt>}
    {data?.classes.map(c => <View key={c.id} style={{gap: 10}}><Txt title>{c.label}</Txt>
      {c.students.map((p, i) => <View key={i} style={{gap: 8}}><Txt>{p.student} · {p.answered}/{p.total}</Txt>
        {!p.skills.length && <Txt muted>{t.empty}</Txt>}
        {p.skills.map(s => <Txt key={s.id}>{ar ? s.nameAr : s.nameEn} · {t.due}: {s.due} · {t.interval}: {s.interval}</Txt>)}
        {role === 'STUDENT' && <>
          {!p.current && <Button disabled={disabled || p.day === today && p.total > 0 || !p.skills.some(s => s.due <= today && s.available)} onPress={() => void act('review/' + c.id + '/start', {})}>{t.start}</Button>}
          {!p.current && p.skills.some(s => s.due <= today && !s.available) && <Txt>{t.noFresh}</Txt>}
          {p.current && <><Txt title>{p.current.text}</Txt>{p.current.options.map(o => <Button secondary key={o.id} disabled={disabled} onPress={() => void act('review/' + c.id + '/answer', {questionId: p.current!.id, optionId: o.id, day: p.day})}>{o.text}</Button>)}
            {p.current.hint ? <Txt>{p.current.hint}</Txt> : p.current.canHelp && <Button secondary disabled={disabled} onPress={() => void act('review/' + c.id + '/help', {questionId: p.current!.id, day: p.day})}>{t.help}</Button>}
          </>}
          {!!p.total && p.answered === p.total && <Txt>{t.done}</Txt>}
          {p.last && <><Txt>{p.last.correct ? t.correct : t.wrong}{p.last.helped && ' · ' + t.assisted} · {t.due}: {p.last.nextDue}</Txt>
            {p.last.lessons.map(l => <Button secondary key={l.id} onPress={() => void go({page: 'lessons', id: l.id})}>{l.title}</Button>)}
          </>}
        </>}
      </View>)}
    </View>)}
  </Card>;
}
