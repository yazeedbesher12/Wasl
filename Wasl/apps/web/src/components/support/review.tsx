import { useEffect, useState } from 'react';
import Link from 'next/link';
import { reviewCopy, schoolCalendarDay, type ReviewHome } from '@wasl/shared';
import { api } from '@/lib/connected/http';
export function SpacedReview({ar, child, school, teacher, lesson}: {ar: boolean; child?: string; school?: string; teacher: boolean; lesson?: (id: string) => string}) {
  const [data, setData] = useState<ReviewHome>();
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const route = child ? 'review/children/' + child + '?schoolId=' + school : 'review';
  const t = reviewCopy(ar);
  const reload = () => {setFailed(false); setBusy(true); setVersion(v => v + 1);};
  useEffect(() => {let active = true; api<ReviewHome>(route).then(d => {if (active) setData(d);}, () => {if (active) setFailed(true);}).finally(() => {if (active) setBusy(false);}); return () => {active = false;};}, [route, version]);
  async function act(path: string, body: object) {if (busy) return; setBusy(true); try {await api(path, 'POST', body); reload();} catch {setFailed(true); setBusy(false);}}
  const today = schoolCalendarDay(new Date());
  return <section className="adaptive-stack spaced-review" aria-label={t.title} aria-busy={busy}>
    <h2>{t.title}</h2><p>{t.info}</p>
    {failed && <p role="alert">{t.failed}</p>}
    <button className="button secondary" disabled={busy} onClick={reload}>{t.retry}</button>
    {data?.paused && <p>{t.paused}</p>}
    <fieldset disabled={busy || failed || data?.paused}>
      {data?.classes.map(c => <article key={c.id} className="adaptive-row"><h3>{c.label}</h3>
        {c.students.map((p, i) => <div className="adaptive-stack" key={i}><strong>{p.student} · {p.answered}/{p.total}</strong>
          {!p.skills.length && <p>{t.empty}</p>}
          {p.skills.map(s => <p key={s.id}>{ar ? s.nameAr : s.nameEn} · {t.due}: {s.due} · {t.interval}: {s.interval}</p>)}
          {!teacher && !child && <>
            {!p.current && <button className="button" disabled={p.day === today && p.total > 0 || !p.skills.some(s => s.due <= today && s.available)} onClick={() => void act('review/' + c.id + '/start', {})}>{t.start}</button>}
            {!p.current && p.skills.some(s => s.due <= today && !s.available) && <p>{t.noFresh}</p>}
            {p.current && <div className="adaptive-stack"><h4>{p.current.text}</h4>
              {p.current.options.map(o => <button key={o.id} className="button secondary" onClick={() => void act('review/' + c.id + '/answer', {questionId: p.current!.id, optionId: o.id, day: p.day})}>{o.text}</button>)}
              {p.current.hint ? <p>{p.current.hint}</p> : p.current.canHelp && <button className="button secondary" onClick={() => void act('review/' + c.id + '/help', {questionId: p.current!.id, day: p.day})}>{t.help}</button>}
            </div>}
            {!!p.total && p.answered === p.total && <p>{t.done}</p>}
            {p.last && <div role="status"><p>{p.last.correct ? t.correct : t.wrong}{p.last.helped && ' · ' + t.assisted} · {t.due}: {p.last.nextDue}</p>
              {p.last.lessons.map(l => lesson && <p key={l.id}><Link href={lesson(l.id)}>{l.title}</Link></p>)}
            </div>}
          </>}
        </div>)}
      </article>)}
    </fieldset>
  </section>;
}
