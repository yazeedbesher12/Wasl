import Link from 'next/link';
import { coachingCopy, SUPPORT_ACTIONS, type AdaptiveProgress } from '@wasl/shared';

export function CoachingPanel({ progress, ar, lesson, send }: {
  progress: AdaptiveProgress; ar: boolean; lesson?: (id: string) => string;
  send: (route: string, body: object) => void;
}) {
  const t = coachingCopy(ar);
  const c = progress.coaching;
  const q = c?.check;
  if (progress.assistancePaused) return <p>{t.locked}</p>;
  return <>
    {progress.supportHistory?.map(s => <section key={s.skill.id} className="adaptive-row">
      <h4>{t.name(s.skill)}</h4><p>{t.results(s)}</p>
      {!!s.levels.length && <p>{s.levels.map(l => t.levels[l]).join(ar ? ' ← ' : ' → ')}</p>}
      {s.last && <strong>{t.last[s.last]}</strong>}
      {s.needsTeacher && <p>{t.teacher}</p>}
    </section>)}
    {c && !c.needsTeacher && <section className="adaptive-row adaptive-coaching">
      <h4>{t.name(c.skill)} · {t.levels[c.recommended]}</h4>
      <p>{c.prerequisite ? t.gap : t.why}</p>
      {q && <div className="adaptive-stack">
        <strong>{q.confirmation ? (ar ? 'سؤال تحقق مستقل قبل اختيار العلاج' : 'Independent verification before choosing support') : t.check}</strong><p>{q.helped ? t.assisted : t.independent}</p>
        <h4>{q.text}</h4>
        {q.options.map(o => <button type="button" className="button secondary" key={o.id}
          onClick={() => send('check/answer', { questionId: q.id, optionId: o.id })}>{o.text}</button>)}
      </div>}
      {c.message && <div className="adaptive-stack">
        <strong>{t.levels[c.message.level]}</strong>
        {c.message.text ? <p lang={c.message.locale} dir="auto" className="adaptive-message">{c.message.text}</p> : <p>{t.unavailable}</p>}
      </div>}
      {!c.lessons.length && <p>{t.noLesson}</p>}
      {!q?.confirmation && c.lessons.map(l => lesson && <Link key={l.id} href={lesson(l.id)}>{l.title}</Link>)}
      {c.lessons.length > 0 && !c.pauseForCheck && !q?.confirmation && <div className="adaptive-grid">
        {SUPPORT_ACTIONS.map(action => <button type="button" className={action === 'recommended' ? 'button' : 'button secondary'} key={action}
          onClick={() => send('explain', { action, locale: ar ? 'ar' : 'en', revision: c.revision })}>{t.actions[action]}</button>)}
      </div>}
      {!q && c.message && (c.noFresh ? <p>{t.noFresh}</p> :
        <button type="button" className="button" onClick={() => send('check', { revision: c.revision })}>{t.check}</button>)}
    </section>}
  </>;
}
