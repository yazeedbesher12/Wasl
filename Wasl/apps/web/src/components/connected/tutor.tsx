'use client';
import { coachingCopy } from '@wasl/shared';
import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AiStatusDto, ClassDto, LessonDto, TutorAnswerDto, TutorTurn } from '@wasl/shared';
import { errorText } from '@/lib/connected/http';
import { client, useApiSession } from './session';

// Same hue as the other learning-support pages (kept local to avoid an import cycle with support.tsx).
const subjectHue = (id: string) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

type Message = { role: 'student' | 'tutor'; text: string; answer?: TutorAnswerDto };
const HISTORY = 12;

/** Readable messages for the AI states; everything else uses the shared request errors. */
export function aiErrorText(error: unknown, ar: boolean) {
  const { status, body } = (error ?? {}) as { status?: number; body?: { message?: unknown } };
  const message = typeof body?.message === 'string' ? body.message : '';
  if (status === 429 && /allowance/i.test(message)) return ar ? 'استخدمت كل أسئلة اليوم. جرّب مرة أخرى غدًا.' : 'You have used today’s questions. Try again tomorrow.';
  if (status === 429) return ar ? 'المساعد مشغول الآن. حاول بعد قليل.' : 'The assistant is busy. Try again in a moment.';
  if (status === 503) return ar ? 'المساعد الذكي غير مفعّل في هذه المدرسة بعد.' : 'The AI assistant is not switched on for this school yet.';
  if (status === 422) return ar ? 'لم يستطع المساعد المساعدة في هذا الطلب. جرّب صياغة أخرى.' : 'The assistant could not help with this. Try asking another way.';
  if (status === 502) return ar ? 'تعذّر الوصول إلى المساعد الآن. حاول مرة أخرى.' : 'Could not reach the assistant. Please try again.';
  return errorText(error, ar);
}

/** The student AI tutor: answers only from the published lessons of one class, with links to the lessons it used. */
export function Tutor({ href }: { href: (page: string, id?: string) => string }) {
  const { locale } = useApiSession();
  const ar = locale === 'ar';
  const [classes, setClasses] = useState<ClassDto[]>();
  const [status, setStatus] = useState<AiStatusDto>();
  const [loadError, setLoadError] = useState<unknown>();
  const [classId, setClassId] = useState('');
  const [lessons, setLessons] = useState<LessonDto[]>([]);
  const [lessonId, setLessonId] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const end = useRef<HTMLLIElement>(null);

  useEffect(() => {
    let active = true;
    Promise.all([client.classes({ limit: 100 }), client.aiStatus()]).then(([page, s]) => {
      if (!active) return;
      setClasses(page.items); setStatus(s);
      if (page.items.length === 1) setClassId(page.items[0].assignment.id);
    }, e => { if (active) setLoadError(e); });
    return () => { active = false; };
  }, []);
  // A new class starts a new conversation; its published lessons fill the optional focus picker.
  useEffect(() => {
    setMessages([]); setLessonId(''); setLessons([]); setError(undefined);
    if (!classId) return;
    let active = true;
    (async () => {
      const units = (await client.units({ sectionSubjectId: classId, limit: 100 })).items;
      const ids = new Set(units.map(u => u.id));
      const rows = (await client.lessons({ limit: 100, status: 'PUBLISHED' })).items.filter(l => ids.has(l.unitId));
      if (active) setLessons(rows);
    })().catch(() => undefined);
    return () => { active = false; };
  }, [classId]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [messages.length, busy]);

  if (loadError) return <p className="form-alert" role="alert">{aiErrorText(loadError, ar)}</p>;
  if (!classes || !status) return <p role="status" className="sp-loading">{ar ? 'جاري التحميل...' : 'Loading...'}</p>;
  if (status.assistancePaused) return <p role="status">{coachingCopy(ar).locked}</p>;
  if (!status.enabled) return <div className="panel sp-empty"><span className="sp-empty-icon" aria-hidden="true">✨</span>
    <h2>{ar ? 'المساعد الذكي غير مفعّل بعد' : 'The AI tutor is not on yet'}</h2>
    <p className="muted">{ar ? 'سيظهر هنا عندما تفعّله المدرسة.' : 'It appears here once your school switches it on.'}</p></div>;

  const left = Math.max(0, status.limit - status.used);
  const chosen = classes.find(c => c.assignment.id === classId);
  const subject = (c: ClassDto) => (ar ? c.subject.nameAr || c.subject.nameEn : c.subject.nameEn || c.subject.nameAr);
  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || !classId || busy) return;
    const history: TutorTurn[] = messages.slice(-HISTORY).map(m => ({ role: m.role, text: m.text.slice(0, 4000) }));
    setMessages(list => [...list, { role: 'student', text: q }]);
    setQuestion(''); setBusy(true); setError(undefined);
    try {
      const answer = await client.askTutor({ sectionSubjectId: classId, question: q, history, locale, ...(lessonId ? { lessonId } : {}) });
      setMessages(list => [...list, { role: 'tutor', text: answer.answer, answer }]);
      setStatus(s => s && { ...s, ...answer.usage });
    } catch (e) {
      setError(e);
      setMessages(list => list.slice(0, -1));
      setQuestion(q);
    } finally { setBusy(false); }
  };
  const starters = ar
    ? ['اشرح لي فكرة الدرس ببساطة', 'أعطني مثالًا من الدرس', 'ما أهم النقاط لأراجعها؟']
    : ['Explain the main idea simply', 'Give me an example from the lesson', 'What should I revise first?'];

  return <div className="sp-flow tutor">
    <section className="panel tutor-head" style={chosen ? { '--hue': subjectHue(chosen.subject.id) } as CSSProperties : undefined}>
      <span className="tutor-spark" aria-hidden="true">✨</span>
      <div>
        <h2 className="section-title">{ar ? 'اسأل مساعدك الذكي' : 'Ask your AI tutor'}</h2>
        <p className="muted">{ar ? 'يجيب من دروس صفّك المنشورة فقط، ويدلّك على الدرس الذي أخذ منه الإجابة. في الواجبات يعطيك تلميحات بدل الحل.'
          : 'It answers only from your class’s published lessons and shows which lesson it used. For homework it gives hints, not answers.'}</p>
      </div>
      <span className="tutor-quota" aria-live="polite">{ar ? `متبقٍ اليوم: ${left} من ${status.limit}` : `Left today: ${left} of ${status.limit}`}</span>
    </section>
    <div className="panel tutor-context">
      <label>{ar ? 'المادة' : 'Subject'}<select value={classId} onChange={e => setClassId(e.target.value)}>
        <option value="">{ar ? 'اختر' : 'Choose'}</option>
        {classes.map(c => <option key={c.assignment.id} value={c.assignment.id}>{subject(c)} · {c.section.name}</option>)}
      </select></label>
      <label>{ar ? 'الدرس (اختياري)' : 'Lesson (optional)'}<select value={lessonId} disabled={!classId || !lessons.length} onChange={e => setLessonId(e.target.value)}>
        <option value="">{ar ? 'كل دروس المادة' : 'All lessons in this subject'}</option>
        {lessons.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}
      </select></label>
    </div>
    {!classId ? <div className="panel sp-empty"><span className="sp-empty-icon" aria-hidden="true">📚</span><h2>{ar ? 'اختر مادة لتبدأ' : 'Choose a subject to start'}</h2></div> : <>
      <ul className="sp-conversation tutor-conversation" aria-live="polite">
        {!messages.length && <li className="tutor-starters">{starters.map(s => <button key={s} type="button" className="button secondary" disabled={busy || !left} onClick={() => void ask(s)}>{s}</button>)}</li>}
        {messages.map((m, i) => <li key={i} className={'sp-bubble' + (m.role === 'tutor' ? ' teacher tutor-answer' : '')}>
          <header><strong>{m.role === 'tutor' ? (ar ? 'المساعد الذكي' : 'AI tutor') : (ar ? 'أنت' : 'You')}</strong>
            {m.answer && !m.answer.grounded && <span className="badge">{ar ? 'ليس من الدروس' : 'Not from the lessons'}</span>}</header>
          <p>{m.text}</p>
          {!!m.answer?.citations.length && <div className="tutor-sources">
            <small className="muted">{ar ? 'من الدروس:' : 'From the lessons:'}</small>
            {m.answer.citations.map((c, j) => <Link key={j} className="tutor-source" href={href('lessons', c.lessonId)} title={c.quote}>📖 {c.title}</Link>)}
          </div>}
        </li>)}
        {busy && <li className="sp-bubble teacher tutor-thinking" role="status"><span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
          <span className="sr-only">{ar ? 'المساعد يفكّر' : 'The tutor is thinking'}</span></li>}
        <li ref={end} aria-hidden="true" />
      </ul>
      <form className="panel sp-compose tutor-compose" onSubmit={e => { e.preventDefault(); void ask(question); }}>
        <label>{ar ? 'سؤالك' : 'Your question'}<textarea required maxLength={2000} rows={2} value={question} disabled={!left}
          onChange={e => setQuestion(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(question); } }} /></label>
        {error !== undefined && <p className="form-alert" role="alert">{aiErrorText(error, ar)}</p>}
        <div className="tutor-actions">
          <button className="button" disabled={busy || !left || !question.trim()}>{ar ? 'اسأل' : 'Ask'}</button>
          {!!messages.length && <button type="button" className="button secondary" disabled={busy} onClick={() => { setMessages([]); setError(undefined); }}>{ar ? 'محادثة جديدة' : 'New conversation'}</button>}
        </div>
      </form>
    </>}
  </div>;
}
