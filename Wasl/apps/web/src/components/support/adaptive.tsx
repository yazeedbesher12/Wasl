'use client';
import Link from 'next/link';
import { AssignedSupport, SupportGroups } from './groups';
import { OfflineLink } from './offline-download';
import { SpacedReview } from './review';
import { MisconceptionPanel } from './misconceptions';
import { CoachingPanel } from './coaching';
import { useEffect, useState } from 'react';
import { adaptiveCopy, explain, misconceptionForm, misconceptionCopy, newSetup, setupForm, type AdaptiveHome, type SetupField } from '@wasl/shared';
import { api } from '@/lib/connected/http';


export function Adaptive({ ar, child, school, lesson }: {
  ar: boolean; child?: string; school?: string; lesson?: (id: string) => string;
}) {
  const t = adaptiveCopy(ar);
  const path = child ? 'adaptive/children/' + child + '?schoolId=' + school : 'adaptive';
  const [home, setHome] = useState<AdaptiveHome>();
  const [draft, setDraft] = useState(newSetup);
  const [editing, edit] = useState(false);
  const [busy, setBusy] = useState(true);
  const [failed, fail] = useState(false);
  const [revision, reload] = useState(0);
  useEffect(() => {
    let active = true;
    api<AdaptiveHome>(path).then(data => { if (active) setHome(data); }, () => { if (active) fail(true); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [path, revision]);
  function refresh() { fail(false); setBusy(true); reload(v => v + 1); }
  async function act(route: string, body: object) {
    if (busy) return;
    setBusy(true);
    try {
      await api(route, 'POST', body);
      if (route === 'adaptive') { edit(false); setDraft(newSetup()); }
      refresh();
    } catch { fail(true); setBusy(false); }
  }
  const patterns = misconceptionForm(home?.catalog ?? [], draft, ar);
  const mt = misconceptionCopy(ar);
  const form = setupForm(home?.catalog ?? [], draft, ar);
  const field = (f: SetupField) => <label key={f.label}>{f.label}
    {f.options ? <select value={f.value} onChange={e => setDraft(f.change(e.target.value))}>
      {!f.options.some(o => o.value === '') && <option disabled value="">{ar ? 'اختر' : 'Choose'}</option>}
      {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      : <input value={f.value} type={f.numeric ? 'number' : 'text'} min={1} max={50} maxLength={300}
          onChange={e => setDraft(f.change(e.target.value))} />}
  </label>;
  return <section className={'panel ' + 'adaptive-box'} aria-busy={busy} aria-label={t.title}>
    {home?.catalog ? <SupportGroups ar={ar} catalog={home.catalog} /> : home && !child && lesson && <AssignedSupport ar={ar} lesson={lesson} />}
    {home && !home.catalog && !child && <OfflineLink ar={ar} />}
    <SpacedReview ar={ar} child={child} school={school} teacher={!home || !!home.catalog} lesson={lesson} />
    <h2 className="section-title">{t.title}</h2><p>{t.info}</p>
    {busy && <p role="status">{t.working}</p>}
    {failed && <div role="alert">{t.failed} <button className="button secondary" onClick={refresh}>{t.retry}</button></div>}
    <fieldset disabled={busy || failed}>
      {home?.catalog && <><button className="button" aria-expanded={editing} onClick={() => edit(!editing)}>{editing ? t.close : t.create}</button>
        {editing && <div className={'adaptive-stack'}>
          <p>{form.guidance}</p><div className={'adaptive-grid'}>{form.fields.map(field)}</div>
          <h3>{form.targetLabel}</h3>
          {form.targets.map(s => <label key={s.id}><input type="checkbox" checked={s.selected} onChange={() => setDraft(s.toggle())} /> {s.label}</label>)}
          <h3>{mt.configure}</h3><p>{mt.configureInfo}</p>
          {patterns.rows.map(m => <div className="adaptive-row" key={m.id}>
            <div className="adaptive-grid">{m.fields.map(field)}</div>
            <button className="button secondary" onClick={() => setDraft(m.remove())}>{mt.remove}</button>
          </div>)}
          <button className="button secondary" disabled={!patterns.canAdd} onClick={() => setDraft(patterns.add())}>{mt.add}</button>
          <h3>{form.poolLabel}</h3>
          {form.questions.map(q => <div key={q.id} className={'adaptive-row'}>
            <label><input type="checkbox" checked={q.selected} onChange={() => setDraft(q.toggle())} /> {q.label}</label>
            {q.selected && <div className={'adaptive-grid'}>{q.controls.map(field)}</div>}
          </div>)}
          {form.warning && <p role="status">{form.warning}</p>}
          <button className="button" disabled={!form.valid} onClick={() => void act('adaptive', draft)}>{t.publish}</button>
        </div>}</>}
      {home && !home.activities.length && <p>{t.empty}</p>}
      {home?.activities.map(a => <article key={a.id} className={'adaptive-row'}>
        <h3>{a.title} · {t[a.mode]} · {a.limit}</h3>
        {!home.catalog && !child && !a.progress.length && <button className="button" onClick={() => void act('adaptive/' + a.id + '/start', {})}>{t.start}</button>}
        {a.progress.map((p, index) => <div className={'adaptive-stack'} key={index} aria-live="polite">
          <strong>{p.student} · {t.saved} {p.answered}/{a.limit}</strong>
          {p.current && <div className={'adaptive-stack'} key={p.current.id}>
            <h4>{p.current.text}</h4>
            {p.current.options.map(o => <button key={o.id} className="button secondary"
              onClick={() => void act('adaptive/' + a.id + '/answer', { questionId: p.current!.id, optionId: o.id })}>{o.text}</button>)}
            {p.current.hint ? <p>{p.current.hint}</p> : p.current.canHelp && <button className="button"
              onClick={() => void act('adaptive/' + a.id + '/help', { questionId: p.current!.id })}>{t.hint}</button>}
          </div>}
          <MisconceptionPanel progress={p} ar={ar} lesson={lesson} teacher={!!home.catalog}
            send={(route, body) => void act('adaptive/' + a.id + '/' + route, body)}
            review={(sessionId, body) => void act('adaptive/' + sessionId + '/misconceptions/review', body)} />
          <CoachingPanel progress={p} ar={ar} lesson={lesson} send={(route, body) => void act('adaptive/' + a.id + '/' + route, body)} />
          {p.stop && <p>{t[p.stop]}</p>}
          {p.report?.map(r => {
            const copy = explain(r, ar);
            return <div key={r.skill.id} className={'adaptive-row'}><h4>{t.skill(r.skill)} · {copy.label}</h4>
              <p>{copy.counts}</p><p>{copy.reason}</p>
              {r.lessons.map(l => lesson ? <Link key={l.id} href={lesson(l.id)}>{t.lesson} · {l.title}</Link> : <span key={l.id}>{t.lesson} · {l.title}</span>)}
            </div>;
          })}
        </div>)}
      </article>)}
    </fieldset>
  </section>;
}
