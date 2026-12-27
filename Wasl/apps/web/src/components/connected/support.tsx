'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { formatSchoolDate, skillLevel } from '@wasl/shared';
import type { AttendanceStatus, AttendanceSummaryDto, CatchUpPlanDto, ClassDto, ClassRef, DiscussionDetailDto, DiscussionDto, LearningPathDto, LessonProgressDto, SkillMapDto, TimetableEntryDto } from '@wasl/shared';
import { errorText } from '@/lib/connected/http';
import { client, useApiSession } from './session';
import { CountUp, Stagger, StaggerItem } from '../motion';
import { Adaptive } from '../support/adaptive';
import { Tutor } from './tutor';

/** Student and parent learning-support pages, inside the connected workspace. */
export const supportPages = ['timetable', 'discussions', 'skills', 'path', 'catchup', 'attendance', 'tutor'];
const DAYS: [string, string][] = [['الأحد', 'Sunday'], ['الاثنين', 'Monday'], ['الثلاثاء', 'Tuesday'], ['الأربعاء', 'Wednesday'], ['الخميس', 'Thursday'], ['الجمعة', 'Friday'], ['السبت', 'Saturday']];
const STATUS: Record<AttendanceStatus, [string, string]> = { PRESENT: ['حاضر', 'Present'], LATE: ['متأخر', 'Late'], ABSENT: ['غائب', 'Absent'], EXCUSED: ['غياب بعذر', 'Excused'] };
const LEVEL: Record<string, [string, string]> = { mastered: ['متقن', 'Mastered'], developing: ['قيد التطوّر', 'Developing'], weak: ['يحتاج دعمًا', 'Needs support'], unassessed: ['لم يُقيَّم بعد', 'Not assessed yet'] };

/** A stable, friendly hue for each subject. */
export function subjectHue(id: string) { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
const subject = (c: ClassRef, ar: boolean) => (ar ? c.subjectNameAr || c.subjectNameEn : c.subjectNameEn || c.subjectNameAr) || '—';

function useLoad<T>(read: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string; data?: T; error?: unknown }>({ key: '' });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    read().then(data => { if (active) setState({ key, data }); }, error => { if (active) setState({ key, error }); });
    return () => { active = false; };
    // The key captures every input of read().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);
  const current = state.key === key ? state : { key };
  return { ...current, retry: () => setVersion(v => v + 1) };
}
function Loader({ error, retry, ar }: { error?: unknown; retry: () => void; ar: boolean }) {
  return error ? <p className="form-alert" role="alert">{errorText(error, ar)} <button className="button secondary" onClick={retry}>{ar ? 'إعادة المحاولة' : 'Retry'}</button></p>
    : <p role="status" className="sp-loading">{ar ? 'جاري التحميل...' : 'Loading...'}</p>;
}
function Empty({ icon, title, text }: { icon: string; title: string; text?: string }) {
  return <div className="panel sp-empty"><span className="sp-empty-icon" aria-hidden="true">{icon}</span><h2>{title}</h2>{text && <p className="muted">{text}</p>}</div>;
}

export function LearnerSupport({ page, role, child, school, id, href }: { page: string; role: string; child: string; school: string; id?: string; href: (page: string, id?: string) => string }) {
  const { locale } = useApiSession();
  const ar = locale === 'ar';
  const parent = role === 'parent';
  const props = { ar, parent, child, school, href };
  switch (page) {
    case 'timetable': return <Timetable {...props} />;
    case 'attendance': return <Attendance {...props} />;
    case 'skills': return <Skills {...props} />;
    case 'path': return <><Adaptive key={child + school} ar={ar} child={parent ? child : undefined} school={school}
      lesson={lessonId => href('lessons', lessonId)} /><Path {...props} /></>;
    case 'catchup': return <CatchUp {...props} />;
    case 'discussions': return parent ? null : id ? <Thread id={id} ar={ar} href={href} /> : <Discussions ar={ar} href={href} />;
    case 'tutor': return parent || id ? null : <Tutor href={href} />;
    default: return null;
  }
}
type Props = { ar: boolean; parent: boolean; child: string; school: string; href: (page: string, id?: string) => string };

// ---------- Timetable ----------
function Timetable({ ar, parent, child, school }: Props) {
  const load = useLoad<TimetableEntryDto[]>(() => parent ? client.childTimetable(child, school) : client.timetable(), `${child}:${school}`);
  const today = new Date().getDay();
  if (!load.data) return <Loader error={load.error} retry={load.retry} ar={ar} />;
  if (!load.data.length) return <Empty icon="🗓️" title={ar ? 'لم يُنشر الجدول بعد' : 'No timetable yet'} text={ar ? 'سيظهر هنا بعد أن تضيفه إدارة المدرسة.' : 'It appears here once the school adds it.'} />;
  const days = [0, 1, 2, 3, 4, 5, 6].filter(d => d <= 4 || load.data!.some(e => e.slot.weekday === d));
  const now = new Date().toTimeString().slice(0, 5);
  const next = load.data.find(e => e.slot.weekday === today && e.slot.endsAt > now);
  return <div className="sp-flow">
    {next && <div className="panel sp-next" style={{ '--hue': subjectHue(next.class.subjectId) } as CSSProperties}>
      <span className="sp-next-dot" aria-hidden="true" />
      <div><small>{next.slot.startsAt <= now ? (ar ? 'الحصة الآن' : 'Happening now') : (ar ? 'الحصة القادمة اليوم' : 'Next today')}</small>
        <strong>{subject(next.class, ar)}</strong></div>
      <span className="sp-time">{next.slot.startsAt}–{next.slot.endsAt}</span>
    </div>}
    <div className="sp-week" role="list">
      {days.map(d => {
        const entries = load.data!.filter(e => e.slot.weekday === d);
        return <section key={d} role="listitem" className={'sp-day' + (d === today ? ' today' : '')} aria-label={DAYS[d][ar ? 0 : 1]}>
          <h2>{DAYS[d][ar ? 0 : 1]}{d === today && <span className="sp-today">{ar ? 'اليوم' : 'Today'}</span>}</h2>
          {entries.length ? <Stagger className="sp-slots">{entries.map(e => <StaggerItem key={e.slot.id}>
            <article className="sp-slot" style={{ '--hue': subjectHue(e.class.subjectId) } as CSSProperties}>
              <span className="sp-time">{e.slot.startsAt}–{e.slot.endsAt}</span>
              <strong>{subject(e.class, ar)}</strong>
              <small>{[e.class.sectionName, e.slot.room, e.class.teacher?.fullName].filter(Boolean).join(' · ')}</small>
            </article>
          </StaggerItem>)}</Stagger> : <p className="muted sp-free">{ar ? 'لا حصص' : 'No classes'}</p>}
        </section>;
      })}
    </div>
  </div>;
}

// ---------- Attendance ----------
function Ring({ value, label }: { value: number | null; label: string }) {
  const r = 52; const c = 2 * Math.PI * r; const pct = value ?? 0;
  return <figure className="sp-ring" aria-label={label}>
    <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r={r} className="sp-ring-track" />
      <circle cx="60" cy="60" r={r} className="sp-ring-fill" style={{ strokeDasharray: c, strokeDashoffset: c - c * pct / 100 } as CSSProperties} /></svg>
    <figcaption><strong>{value === null ? '—' : <><CountUp value={Math.round(pct)} />%</>}</strong><small>{label}</small></figcaption>
  </figure>;
}
function Attendance({ ar, parent, child, school }: Props) {
  const load = useLoad<AttendanceSummaryDto>(() => parent ? client.childAttendance(child, school) : client.myAttendance(), `${child}:${school}`);
  if (!load.data) return <Loader error={load.error} retry={load.retry} ar={ar} />;
  const s = load.data;
  return <div className="sp-flow">
    <div className="panel sp-attendance-head">
      <Ring value={s.rate} label={ar ? 'نسبة الحضور' : 'Attendance rate'} />
      <ul className="sp-chips">{(Object.keys(STATUS) as AttendanceStatus[]).map(k => <li key={k} className={'sp-chip status-' + k.toLowerCase()}>
        <strong><CountUp value={s.counts[k]} /></strong>{STATUS[k][ar ? 0 : 1]}</li>)}</ul>
    </div>
    {s.records.length ? <section className="panel sp-attendance-record"><h2 className="section-title">{ar ? 'السجلّ' : 'Record'}</h2>
      <ul className="sp-records">{s.records.map(r => <li key={r.id}>
        <time dateTime={r.date}>{formatSchoolDate(ar ? 'ar' : 'en', r.date)}</time>
        <span>{subject(r.class, ar)}</span>
        <span className={'sp-chip status-' + r.status.toLowerCase()}>{STATUS[r.status][ar ? 0 : 1]}</span>
        {r.note && <small className="muted">{r.note}</small>}
      </li>)}</ul></section>
      : <Empty icon="✅" title={ar ? 'لا توجد سجلات حضور بعد' : 'No attendance records yet'} />}
  </div>;
}

// ---------- Skill map ----------
function Skills({ ar, parent, child, school }: Props) {
  const load = useLoad<SkillMapDto>(() => parent ? client.childSkillMap(child, school) : client.mySkillMap(), `${child}:${school}`);
  if (!load.data) return <Loader error={load.error} retry={load.retry} ar={ar} />;
  const all = load.data.subjects.flatMap(s => s.skills);
  if (!all.length) return <Empty icon="⭐" title={ar ? 'لا توجد مهارات بعد' : 'No skills yet'} text={ar ? 'تظهر المهارات عندما يحدّدها المعلّم وتُنشر نتائج مرتبطة بها.' : 'Skills appear once teachers define them and release linked results.'} />;
  const count = (level: string) => all.filter(s => s.level === level).length;
  return <div className="sp-flow">
    <ul className="sp-chips sp-level-summary">{['mastered', 'developing', 'weak', 'unassessed'].map(l => <li key={l} className={'sp-chip level-' + l}><strong><CountUp value={count(l)} /></strong>{LEVEL[l][ar ? 0 : 1]}</li>)}</ul>
    {load.data.subjects.map(sub => <section key={sub.subjectId} className="panel sp-subject" style={{ '--hue': subjectHue(sub.subjectId) } as CSSProperties}>
      <h2>{ar ? sub.nameAr || sub.nameEn : sub.nameEn || sub.nameAr}</h2>
      <Stagger className="sp-skills">{sub.skills.map(s => <StaggerItem key={s.skill.id}>
        <div className={'sp-skill level-' + s.level}>
          <div className="sp-skill-head"><strong>{ar ? s.skill.nameAr : s.skill.nameEn}{s.level === 'mastered' && <span className="sp-star" aria-hidden="true">★</span>}</strong>
            <span>{s.score === null ? LEVEL.unassessed[ar ? 0 : 1] : `${Math.round(s.score)}% · ${LEVEL[s.level][ar ? 0 : 1]}`}</span></div>
          <div className="sp-bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.score ?? 0} aria-label={ar ? s.skill.nameAr : s.skill.nameEn}>
            <span style={{ '--value': `${s.score ?? 0}%` } as CSSProperties} /></div>
          {s.skill.description && <small className="muted">{s.skill.description}</small>}
        </div>
      </StaggerItem>)}</Stagger>
    </section>)}
  </div>;
}

// ---------- Learning path ----------
function Path({ ar, parent, child, school, href }: Props) {
  const load = useLoad<LearningPathDto>(() => parent ? client.childLearningPath(child, school) : client.myLearningPath(), `${child}:${school}`);
  if (!load.data) return <Loader error={load.error} retry={load.retry} ar={ar} />;
  const items = load.data.items;
  if (!items.length) return <Empty icon="🚀" title={ar ? 'لا خطوات مقترحة الآن' : 'Nothing to strengthen right now'} text={ar ? 'عندما تحتاج مهارة إلى دعم، ستظهر هنا خطوات من معلّمك.' : 'When a skill needs support, your teacher’s steps appear here.'} />;
  const done = items.filter(i => i.done).length;
  return <div className="sp-flow">
    <div className="panel sp-progress-head"><strong><CountUp value={done} /> / {items.length}</strong><span>{ar ? 'خطوات مكتملة' : 'steps completed'}</span>
      <div className="sp-bar"><span style={{ '--value': `${done / items.length * 100}%` } as CSSProperties} /></div></div>
    <ol className="sp-steps">{items.map(i => <li key={i.ruleId} className={i.done ? 'done' : ''} style={{ '--hue': subjectHue(i.class.subjectId) } as CSSProperties}>
      <span className="sp-step-mark" aria-hidden="true">{i.done ? '✓' : ''}</span>
      <div className="panel sp-step">
        <header><strong>{ar ? i.skill.nameAr : i.skill.nameEn}</strong><small>{subject(i.class, ar)} · {ar ? `مستواك ${Math.round(i.score)}% والهدف ${i.threshold}%` : `You are at ${Math.round(i.score)}%, aim for ${i.threshold}%`}</small></header>
        {i.note && <p>{i.note}</p>}
        <div className="actions">
          {i.lesson && (parent ? <span className="badge">{i.lesson.title}</span>
            : <Link className={'button' + (i.lesson.done ? ' secondary' : '')} href={href('lessons', i.lesson.id)}>{i.lesson.done ? '✓ ' : '📖 '}{i.lesson.title}</Link>)}
          {i.assessment && (parent ? <span className="badge">{i.assessment.title}</span>
            : <Link className={'button' + (i.assessment.done ? ' secondary' : '')} href={href('tasks', i.assessment.id)}>{i.assessment.done ? '✓ ' : '✏️ '}{i.assessment.title}</Link>)}
        </div>
      </div>
    </li>)}</ol>
  </div>;
}

// ---------- Catch-up plans ----------
function CatchUp({ ar, parent, child, school, href }: Props) {
  const load = useLoad<CatchUpPlanDto[]>(() => parent ? client.childCatchUpPlans(child, school) : client.myCatchUpPlans(), `${child}:${school}`);
  const [plans, setPlans] = useState<CatchUpPlanDto[]>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<unknown>();
  useEffect(() => { setPlans(load.data); }, [load.data]);
  if (!plans) return <Loader error={load.error} retry={load.retry} ar={ar} />;
  if (!plans.length) return <Empty icon="🌤️" title={ar ? 'لا توجد خطة تعويض' : 'No catch-up plan'} text={ar ? 'إذا فاتتك دروس، يستطيع معلّمك إعداد خطة لك.' : 'If you miss lessons, your teacher can prepare a plan.'} />;
  const tick = async (plan: CatchUpPlanDto, itemId: string, done: boolean) => {
    setBusy(itemId); setError(undefined);
    try { const updated = await client.markCatchUpItem(plan.id, itemId, done); setPlans(list => list?.map(p => p.id === plan.id ? updated : p)); }
    catch (e) { setError(e); } finally { setBusy(''); }
  };
  const locale = ar ? 'ar' : 'en';
  return <div className="sp-flow">
    {error !== undefined && <p className="form-alert" role="alert">{errorText(error, ar)}</p>}
    {plans.map(p => {
      const done = p.items.filter(i => i.doneAt).length;
      const dates = [...new Set(p.items.map(i => i.dueOn))];
      return <section key={p.id} className={'panel sp-plan status-' + p.status.toLowerCase()} style={{ '--hue': subjectHue(p.class.subjectId) } as CSSProperties}>
        <header className="sp-plan-head">
          <div><h2>{subject(p.class, ar)}</h2><small className="muted">{ar ? 'حتى' : 'Until'} {formatSchoolDate(locale, p.deadline)}{p.note ? ' · ' + p.note : ''}</small></div>
          <Ring value={p.items.length ? done / p.items.length * 100 : 0} label={ar ? 'المنجز' : 'Done'} />
        </header>
        <ol className="sp-timeline">{dates.map(d => <li key={d}>
          <time dateTime={d}>{formatSchoolDate(locale, d)}</time>
          <ul>{p.items.filter(i => i.dueOn === d).map(i => <li key={i.id} className={i.doneAt ? 'done' : ''}>
            <label className="sp-check">
              <input type="checkbox" checked={!!i.doneAt} disabled={parent || p.status !== 'ACTIVE' || busy === i.id} onChange={e => void tick(p, i.id, e.target.checked)} />
              <span aria-hidden="true">{i.kind === 'LESSON' ? '📖' : '✏️'}</span>{i.title}
            </label>
            {!parent && <Link className="sp-open" href={i.kind === 'LESSON' ? href('lessons', i.lessonId!) : href('tasks', i.assessmentId!)}>{ar ? 'فتح' : 'Open'}</Link>}
          </li>)}</ul>
        </li>)}</ol>
      </section>;
    })}
  </div>;
}

// ---------- Discussions (students) ----------
function Discussions({ ar, href }: { ar: boolean; href: (page: string, id?: string) => string }) {
  const [classId, setClassId] = useState('');
  const classes = useLoad<ClassDto[]>(() => client.classes({ limit: 100 }).then(p => p.items), 'classes');
  const list = useLoad(() => client.discussions({ limit: 50, ...(classId ? { sectionSubjectId: classId } : {}) }), 'list:' + classId);
  const [title, setTitle] = useState(''); const [body, setBody] = useState(''); const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState<unknown>();
  const names = useMemo(() => new Map((classes.data ?? []).map(c => [c.assignment.id, ar ? c.subject.nameAr : c.subject.nameEn])), [classes.data, ar]);
  const submit = async () => {
    setBusy(true); setError(undefined);
    try { await client.createDiscussion({ sectionSubjectId: target, title, body }); setTitle(''); setBody(''); list.retry(); }
    catch (e) { setError(e); } finally { setBusy(false); }
  };
  return <div className="sp-flow">
    <form className="panel sp-compose" onSubmit={e => { e.preventDefault(); void submit(); }}>
      <h2 className="section-title">{ar ? 'اطرح سؤالًا على صفّك' : 'Ask your class'}</h2>
      <label>{ar ? 'المادة' : 'Subject'}<select required value={target} onChange={e => setTarget(e.target.value)}>
        <option value="">{ar ? 'اختر' : 'Choose'}</option>
        {(classes.data ?? []).map(c => <option key={c.assignment.id} value={c.assignment.id}>{ar ? c.subject.nameAr : c.subject.nameEn} · {c.section.name}</option>)}
      </select></label>
      <label>{ar ? 'العنوان' : 'Title'}<input required maxLength={200} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label>{ar ? 'السؤال' : 'Question'}<textarea required maxLength={5000} rows={3} value={body} onChange={e => setBody(e.target.value)} /></label>
      {error !== undefined && <p className="form-alert" role="alert">{errorText(error, ar)}</p>}
      <button className="button" disabled={busy}>{ar ? 'نشر السؤال' : 'Post question'}</button>
    </form>
    <label className="panel sp-filter">{ar ? 'عرض نقاشات' : 'Show discussions for'}<select value={classId} onChange={e => setClassId(e.target.value)}>
      <option value="">{ar ? 'كل المواد' : 'All subjects'}</option>
      {(classes.data ?? []).map(c => <option key={c.assignment.id} value={c.assignment.id}>{ar ? c.subject.nameAr : c.subject.nameEn}</option>)}
    </select></label>
    {!list.data ? <Loader error={list.error} retry={list.retry} ar={ar} /> : list.data.items.length ? <Stagger className="sp-threads">
      {list.data.items.map((d: DiscussionDto) => <StaggerItem key={d.id}>
        <Link className="panel sp-thread-card" href={href('discussions', d.id)} style={{ '--hue': subjectHue(d.sectionSubjectId) } as CSSProperties}>
          <strong>{d.title}</strong>
          <small className="muted">{names.get(d.sectionSubjectId) ?? ''} · {d.author.fullName}</small>
          <span className="sp-replies">💬 {d.postCount}{d.locked && <span className="badge">{ar ? 'مغلق' : 'Locked'}</span>}</span>
        </Link>
      </StaggerItem>)}
    </Stagger> : <Empty icon="💬" title={ar ? 'لا توجد نقاشات بعد' : 'No discussions yet'} text={ar ? 'كن أول من يسأل!' : 'Be the first to ask!'} />}
  </div>;
}
function Thread({ id, ar }: { id: string; ar: boolean; href: (page: string, id?: string) => string }) {
  const load = useLoad<DiscussionDetailDto>(() => client.discussion(id), id);
  const [reply, setReply] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<unknown>();
  if (!load.data) return <Loader error={load.error} retry={load.retry} ar={ar} />;
  const { discussion, posts } = load.data;
  const locale = ar ? 'ar' : 'en';
  const send = async () => {
    setBusy(true); setError(undefined);
    try { await client.replyToDiscussion(id, reply); setReply(''); load.retry(); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const bubble = (key: string, name: string, teacher: boolean, at: string, body: ReactNode) => <li key={key} className={'sp-bubble' + (teacher ? ' teacher' : '')}>
    <header><strong>{name}</strong>{teacher && <span className="badge">{ar ? 'المعلّم' : 'Teacher'}</span>}<time dateTime={at}>{formatSchoolDate(locale, at, true)}</time></header>
    <p>{body}</p></li>;
  return <div className="sp-flow">
    <article className="panel sp-question"><h2>{discussion.title}</h2>{discussion.locked && <span className="badge">{ar ? 'النقاش مغلق' : 'Discussion locked'}</span>}</article>
    <ul className="sp-conversation">
      {bubble(discussion.id, discussion.author.fullName, false, discussion.createdAt, discussion.body)}
      {posts.map(p => bubble(p.id, p.author.fullName, p.authorRole === 'TEACHER', p.createdAt, p.body))}
    </ul>
    {!discussion.locked && <form className="panel sp-compose" onSubmit={e => { e.preventDefault(); void send(); }}>
      <label>{ar ? 'ردّك' : 'Your reply'}<textarea required maxLength={5000} rows={3} value={reply} onChange={e => setReply(e.target.value)} /></label>
      {error !== undefined && <p className="form-alert" role="alert">{errorText(error, ar)}</p>}
      <button className="button" disabled={busy}>{ar ? 'إرسال' : 'Send'}</button>
    </form>}
  </div>;
}

// ---------- Lesson progress (lesson detail) ----------
export function LessonProgress({ lessonId }: { lessonId: string }) {
  const { locale } = useApiSession();
  const ar = locale === 'ar';
  const [progress, setProgress] = useState<LessonProgressDto>();
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    let active = true;
    // Opening a lesson counts as starting it; progress never decreases.
    client.saveLessonProgress(lessonId, 50).then(p => { if (active) setProgress(p); }, e => { if (active) setError(e); });
    return () => { active = false; };
  }, [lessonId]);
  const finish = async () => { try { setProgress(await client.saveLessonProgress(lessonId, 100)); } catch (e) { setError(e); } };
  if (error) return <p className="form-alert" role="alert">{errorText(error, ar)}</p>;
  if (!progress) return null;
  return progress.completedAt
    ? <p className="banner sp-lesson-done" role="status">✓ {ar ? 'أنهيت هذا الدرس' : 'You finished this lesson'}</p>
    : <button className="button sp-finish" onClick={() => void finish()}>✓ {ar ? 'أنهيت الدرس' : 'I finished this lesson'}</button>;
}
export { skillLevel };
