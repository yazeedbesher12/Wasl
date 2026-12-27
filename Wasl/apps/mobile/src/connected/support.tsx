import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { coachingCopy } from '@wasl/shared';
import type { AiStatusDto, TutorAnswerDto } from '@wasl/shared';
import type { AttendanceStatus, AttendanceSummaryDto, CatchUpPlanDto, ClassDto, ClassRef, DiscussionDetailDto, DiscussionDto, LearningPathDto, LessonProgressDto, Page, SkillMapDto, TimetableEntryDto } from '@wasl/shared';
import { Button, Card, Field, Select, Txt, haptic, styles } from '../ui';
import { enterAt, useRoleTheme } from '../theme';
import { useEducationMotion } from '../education';
import { NativeAdaptive } from './adaptive';
import { useConnected } from './context';

/** Student and parent learning support on mobile. Same API and rules as the web app. */
export const supportPages = ['timetable', 'discussions', 'skills', 'path', 'catchup', 'attendance', 'tutor'];
const DAYS: [string, string][] = [['الأحد', 'Sunday'], ['الاثنين', 'Monday'], ['الثلاثاء', 'Tuesday'], ['الأربعاء', 'Wednesday'], ['الخميس', 'Thursday'], ['الجمعة', 'Friday'], ['السبت', 'Saturday']];
const STATUS: Record<AttendanceStatus, [string, string, string, string]> = {
  PRESENT: ['حاضر', 'Present', '#E3F7EC', '#11683B'], LATE: ['متأخر', 'Late', '#FFF4DC', '#8A5A00'],
  ABSENT: ['غائب', 'Absent', '#FDE8E8', '#A12828'], EXCUSED: ['بعذر', 'Excused', '#EEF1F7', '#4B5873'],
};
const LEVEL: Record<string, [string, string, string]> = {
  mastered: ['متقن', 'Mastered', '#22B566'], developing: ['قيد التطوّر', 'Developing', '#F0A400'],
  weak: ['يحتاج دعمًا', 'Needs support', '#E04848'], unassessed: ['لم يُقيَّم بعد', 'Not assessed yet', '#B8C2D6'],
};
const hue = (id: string) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const tint = (id: string, l = 50) => `hsl(${hue(id)}, 70%, ${l}%)`;
const subject = (c: ClassRef, ar: boolean) => (ar ? c.subjectNameAr || c.subjectNameEn : c.subjectNameEn || c.subjectNameAr) || '—';
const day = (iso: string, ar: boolean) => new Intl.DateTimeFormat(ar ? 'ar-PS' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));

function useApi<T>(path: string | null) {
  const n = useConnected();
  const [state, setState] = useState<{ path: string | null; data?: T; error?: string }>({ path: null });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    let active = true;
    n.api.call<T>(path).then(data => { if (active) setState({ path, data }); }, () => { if (active) setState({ path, error: n.ar ? 'تعذّر تحميل البيانات.' : 'Could not load data.' }); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, version]);
  return { ...(state.path === path ? state : {}), retry: () => setVersion(v => v + 1) };
}
function Loading({ error, retry }: { error?: string; retry: () => void }) {
  const { ar } = useConnected();
  return error ? <Card><Txt>{error}</Txt><Button secondary onPress={retry}>{ar ? 'إعادة المحاولة' : 'Retry'}</Button></Card> : <Txt muted>{ar ? 'جاري التحميل...' : 'Loading...'}</Txt>;
}
function Empty({ icon, title, text }: { icon: string; title: string; text?: string }) {
  return <Card><Txt style={{ fontSize: 42, textAlign: 'center' }}>{icon}</Txt><Txt title style={{ textAlign: 'center' }}>{title}</Txt>{text && <Txt muted style={{ textAlign: 'center' }}>{text}</Txt>}</Card>;
}
function Bar({ value, color }: { value: number | null; color: string }) {
  return <View style={{ height: 10, borderRadius: 99, backgroundColor: '#E9EEF7', overflow: 'hidden' }}>
    <View style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%`, height: '100%', borderRadius: 99, backgroundColor: color }} /></View>;
}
function Chip({ label, value, bg, fg }: { label: string; value: number | string; bg: string; fg: string }) {
  return <View style={{ backgroundColor: bg, borderRadius: 99, paddingVertical: 6, paddingHorizontal: 12, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
    <Txt style={{ color: fg, fontWeight: '800', fontSize: 16 }}>{value}</Txt><Txt style={{ color: fg, fontSize: 13 }}>{label}</Txt></View>;
}

/** Path for the student, or for the selected child when signed in as a parent. */
function useLearnerPath(area: string, ownPath: string) {
  const n = useConnected();
  if (n.role === 'PARENT') return n.child ? `parent/children/${n.child.student.id}/${area}?schoolId=${n.child.school.id}` : null;
  return ownPath;
}

export function NativeSupport() {
  const n = useConnected();
  switch (n.route.page) {
    case 'timetable': return <Timetable />;
    case 'attendance': return <Attendance />;
    case 'skills': return <Skills />;
    case 'path': return <><NativeAdaptive key={n.child?.student.id + ':' + n.child?.school.id} /><Path /></>;
    case 'catchup': return <CatchUp />;
    case 'discussions': return n.role === 'STUDENT' ? (n.route.id ? <Thread id={n.route.id} /> : <Discussions />) : null;
    case 'tutor': return n.role === 'STUDENT' && !n.route.id ? <Tutor /> : null;
    default: return null;
  }
}

function Timetable() {
  const { ar } = useConnected();
  const load = useApi<TimetableEntryDto[]>(useLearnerPath('timetable', 'timetable'));
  if (!load.data) return <Loading error={load.error} retry={load.retry} />;
  if (!load.data.length) return <Empty icon="🗓️" title={ar ? 'لم يُنشر الجدول بعد' : 'No timetable yet'} />;
  const today = new Date().getDay();
  const days = [today, ...[0, 1, 2, 3, 4, 5, 6].filter(d => d !== today)].filter(d => load.data!.some(e => e.slot.weekday === d));
  return <>{days.map((d, i) => <Card key={d} index={i} accent={d === today}>
    <Txt style={{ fontWeight: '800', fontSize: 17 }}>{DAYS[d][ar ? 0 : 1]}{d === today ? (ar ? ' · اليوم' : ' · Today') : ''}</Txt>
    {load.data!.filter(e => e.slot.weekday === d).map(e => <View key={e.slot.id} style={{ borderRadius: 14, padding: 12, backgroundColor: tint(e.class.subjectId, 96), borderStartWidth: 4, borderStartColor: tint(e.class.subjectId) }}>
      <Txt ltr style={{ fontWeight: '800', color: tint(e.class.subjectId, 30) }}>{e.slot.startsAt}–{e.slot.endsAt}</Txt>
      <Txt style={{ fontWeight: '700' }}>{subject(e.class, ar)}</Txt>
      <Txt muted>{[e.class.sectionName, e.slot.room, e.class.teacher?.fullName].filter(Boolean).join(' · ')}</Txt>
    </View>)}
  </Card>)}</>;
}

function Attendance() {
  const { ar } = useConnected();
  const r = useRoleTheme();
  const load = useApi<AttendanceSummaryDto>(useLearnerPath('attendance', 'me/attendance'));
  if (!load.data) return <Loading error={load.error} retry={load.retry} />;
  const s = load.data;
  return <>
    <Card accent>
      <Txt muted>{ar ? 'نسبة الحضور' : 'Attendance rate'}</Txt>
      <Txt style={{ fontSize: 40, lineHeight: 48, fontWeight: '800', color: r.from }}>{s.rate === null ? '—' : Math.round(s.rate) + '%'}</Txt>
      <Bar value={s.rate} color={r.from} />
      <View style={styles.row}>{(Object.keys(STATUS) as AttendanceStatus[]).map(k => <Chip key={k} label={STATUS[k][ar ? 0 : 1]} value={s.counts[k]} bg={STATUS[k][2]} fg={STATUS[k][3]} />)}</View>
    </Card>
    {s.records.length ? s.records.slice(0, 60).map((rec, i) => <Card key={rec.id} index={i}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}><Txt style={{ fontWeight: '700' }}>{subject(rec.class, ar)}</Txt>
        <Chip label={STATUS[rec.status][ar ? 0 : 1]} value="•" bg={STATUS[rec.status][2]} fg={STATUS[rec.status][3]} /></View>
      <Txt muted>{day(rec.date, ar)}{rec.note ? ' · ' + rec.note : ''}</Txt>
    </Card>) : <Empty icon="✅" title={ar ? 'لا توجد سجلات حضور بعد' : 'No attendance records yet'} />}
  </>;
}

function Skills() {
  const { ar } = useConnected();
  const load = useApi<SkillMapDto>(useLearnerPath('skills', 'me/skills'));
  if (!load.data) return <Loading error={load.error} retry={load.retry} />;
  if (!load.data.subjects.length) return <Empty icon="⭐" title={ar ? 'لا توجد مهارات بعد' : 'No skills yet'} text={ar ? 'تظهر بعد نشر نتائج مرتبطة بالمهارات.' : 'They appear after results linked to skills are released.'} />;
  return <>{load.data.subjects.map((sub, i) => <Card key={sub.subjectId} index={i}>
    <Txt style={{ fontWeight: '800', fontSize: 17, color: tint(sub.subjectId, 35) }}>{ar ? sub.nameAr || sub.nameEn : sub.nameEn || sub.nameAr}</Txt>
    {sub.skills.map(s => <View key={s.skill.id} style={{ gap: 6 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Txt style={{ fontWeight: '700' }}>{ar ? s.skill.nameAr : s.skill.nameEn}{s.level === 'mastered' ? ' ★' : ''}</Txt>
        <Txt muted>{s.score === null ? LEVEL.unassessed[ar ? 0 : 1] : `${Math.round(s.score)}% · ${LEVEL[s.level][ar ? 0 : 1]}`}</Txt>
      </View>
      <Bar value={s.score} color={LEVEL[s.level][2]} />
    </View>)}
  </Card>)}</>;
}

function Path() {
  const n = useConnected();
  const { ar } = n;
  const motion = useEducationMotion();
  const load = useApi<LearningPathDto>(useLearnerPath('learning-path', 'me/learning-path'));
  if (!load.data) return <Loading error={load.error} retry={load.retry} />;
  if (!load.data.items.length) return <Empty icon="🚀" title={ar ? 'لا خطوات مقترحة الآن' : 'Nothing to strengthen right now'} />;
  return <>{load.data.items.map((i, index) => <Animated.View key={i.ruleId} entering={enterAt(index, motion)} style={{ flexDirection: 'row', gap: 12 }}>
    <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: i.done ? '#22B566' : tint(i.class.subjectId), alignItems: 'center', justifyContent: 'center' }}>
      <Txt style={{ color: '#fff', fontWeight: '800', textAlign: 'center' }}>{i.done ? '✓' : String(index + 1)}</Txt></View>
    <View style={{ flex: 1 }}><Card>
      <Txt style={{ fontWeight: '800' }}>{ar ? i.skill.nameAr : i.skill.nameEn}</Txt>
      <Txt muted>{subject(i.class, ar)} · {ar ? `مستواك ${Math.round(i.score)}% والهدف ${i.threshold}%` : `You are at ${Math.round(i.score)}%, aim for ${i.threshold}%`}</Txt>
      {i.note && <Txt>{i.note}</Txt>}
      {n.role === 'STUDENT' && i.lesson && <Button secondary={i.lesson.done} onPress={() => void n.go({ page: 'lessons', id: i.lesson!.id })}>{(i.lesson.done ? '✓ ' : '📖 ') + i.lesson.title}</Button>}
      {n.role === 'STUDENT' && i.assessment && <Button secondary={i.assessment.done} onPress={() => void n.go({ page: 'tasks', id: i.assessment!.id })}>{(i.assessment.done ? '✓ ' : '✏️ ') + i.assessment.title}</Button>}
    </Card></View>
  </Animated.View>)}</>;
}

function CatchUp() {
  const n = useConnected();
  const { ar } = n;
  const load = useApi<CatchUpPlanDto[]>(useLearnerPath('catch-up-plans', 'me/catch-up-plans'));
  const [plans, setPlans] = useState<CatchUpPlanDto[]>();
  useEffect(() => { setPlans(load.data); }, [load.data]);
  if (!plans) return <Loading error={load.error} retry={load.retry} />;
  if (!plans.length) return <Empty icon="🌤️" title={ar ? 'لا توجد خطة تعويض' : 'No catch-up plan'} />;
  const tick = (plan: CatchUpPlanDto, itemId: string, done: boolean) => void n.run(() => n.api.call<CatchUpPlanDto>(`catch-up-plans/${plan.id}/items/${itemId}`, 'PATCH', { done }), updated => setPlans(list => list?.map(p => p.id === plan.id ? updated : p)), false);
  return <>{plans.map((p, i) => {
    const done = p.items.filter(v => v.doneAt).length;
    return <Card key={p.id} index={i} accent>
      <Txt style={{ fontWeight: '800', fontSize: 17 }}>{subject(p.class, ar)}</Txt>
      <Txt muted>{(ar ? 'حتى ' : 'Until ') + day(p.deadline, ar)} · {done}/{p.items.length}</Txt>
      <Bar value={p.items.length ? done / p.items.length * 100 : 0} color="#22B566" />
      {p.items.map(item => <Pressable key={item.id} accessibilityRole="checkbox" accessibilityState={{ checked: !!item.doneAt, disabled: n.role !== 'STUDENT' || p.status !== 'ACTIVE' }}
        disabled={n.role !== 'STUDENT' || p.status !== 'ACTIVE'} onPress={() => { haptic(); tick(p, item.id, !item.doneAt); }}
        style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: 10, borderRadius: 12, backgroundColor: item.doneAt ? '#E9F8EF' : '#F5F8FE' }}>
        <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: '#22B566', backgroundColor: item.doneAt ? '#22B566' : '#fff', alignItems: 'center', justifyContent: 'center' }}>
          {item.doneAt && <Txt style={{ color: '#fff', fontWeight: '800', lineHeight: 18 }}>✓</Txt>}</View>
        <View style={{ flex: 1 }}><Txt style={{ textDecorationLine: item.doneAt ? 'line-through' : 'none' }}>{(item.kind === 'LESSON' ? '📖 ' : '✏️ ') + item.title}</Txt><Txt muted>{day(item.dueOn, ar)}</Txt></View>
      </Pressable>)}
    </Card>;
  })}</>;
}

function Discussions() {
  const n = useConnected();
  const { ar } = n;
  const classes = useApi<Page<ClassDto>>('me/classes?limit=100');
  const list = useApi<Page<DiscussionDto>>('discussions?limit=50');
  const [form, setForm] = useState({ sectionSubjectId: '', title: '', body: '' });
  return <>
    <Card>
      <Txt style={{ fontWeight: '800', fontSize: 17 }}>{ar ? 'اطرح سؤالًا على صفّك' : 'Ask your class'}</Txt>
      <Select label={ar ? 'المادة' : 'Subject'} value={form.sectionSubjectId} onChange={v => setForm({ ...form, sectionSubjectId: v })}
        options={(classes.data?.items ?? []).map(c => ({ value: c.assignment.id, label: `${ar ? c.subject.nameAr : c.subject.nameEn} · ${c.section.name}` }))} />
      <Field label={ar ? 'العنوان' : 'Title'} value={form.title} maxLength={200} onChangeText={title => setForm({ ...form, title })} />
      <Field label={ar ? 'السؤال' : 'Question'} value={form.body} maxLength={5000} multiline onChangeText={body => setForm({ ...form, body })} />
      <Button disabled={!form.sectionSubjectId || !form.title.trim() || !form.body.trim()} onPress={() => void n.run(() => n.api.call('discussions', 'POST', form), () => { setForm({ sectionSubjectId: '', title: '', body: '' }); list.retry(); }, false)}>
        {ar ? 'نشر السؤال' : 'Post question'}</Button>
    </Card>
    {!list.data ? <Loading error={list.error} retry={list.retry} /> : list.data.items.length ? list.data.items.map((d, i) => <Card key={d.id} index={i}>
      <Txt style={{ fontWeight: '800' }}>{d.title}</Txt>
      <Txt muted>{d.author.fullName} · 💬 {d.postCount}{d.locked ? (ar ? ' · مغلق' : ' · Locked') : ''}</Txt>
      <Button secondary onPress={() => void n.go({ page: 'discussions', id: d.id })}>{ar ? 'فتح' : 'Open'}</Button>
    </Card>) : <Empty icon="💬" title={ar ? 'لا توجد نقاشات بعد' : 'No discussions yet'} text={ar ? 'كن أول من يسأل!' : 'Be the first to ask!'} />}
  </>;
}
function Thread({ id }: { id: string }) {
  const n = useConnected();
  const { ar } = n;
  const r = useRoleTheme();
  const load = useApi<DiscussionDetailDto>('discussions/' + id);
  const [reply, setReply] = useState('');
  if (!load.data) return <Loading error={load.error} retry={load.retry} />;
  const { discussion, posts } = load.data;
  const bubble = (key: string, name: string, body: string, teacher: boolean, i: number) => <Card key={key} index={i} accent={teacher}>
    <Txt style={{ fontWeight: '700', color: teacher ? r.from : undefined }}>{name}{teacher ? (ar ? ' · المعلّم' : ' · Teacher') : ''}</Txt><Txt>{body}</Txt></Card>;
  return <>
    <Txt title>{discussion.title}</Txt>
    {bubble(discussion.id, discussion.author.fullName, discussion.body, false, 0)}
    {posts.map((p, i) => bubble(p.id, p.author.fullName, p.body, p.authorRole === 'TEACHER', i + 1))}
    {discussion.locked ? <Txt muted>{ar ? 'النقاش مغلق.' : 'This discussion is locked.'}</Txt> : <Card>
      <Field label={ar ? 'ردّك' : 'Your reply'} value={reply} multiline maxLength={5000} onChangeText={setReply} />
      <Button disabled={!reply.trim()} onPress={() => void n.run(() => n.api.call('discussions/' + id + '/posts', 'POST', { body: reply }), () => { setReply(''); load.retry(); }, false)}>{ar ? 'إرسال' : 'Send'}</Button>
    </Card>}
  </>;
}

/** The AI tutor: answers only from the published lessons of one class, and names the lessons it used. */
function aiError(e: unknown, ar: boolean) {
  const { status, message } = (e ?? {}) as { status?: number; message?: string };
  if (status === 429 && /allowance/i.test(message ?? '')) return ar ? 'استخدمت كل أسئلة اليوم. جرّب غدًا.' : 'You have used today’s questions. Try tomorrow.';
  if (status === 429) return ar ? 'المساعد مشغول الآن. حاول بعد قليل.' : 'The assistant is busy. Try again shortly.';
  if (status === 503) return ar ? 'المساعد الذكي غير مفعّل بعد.' : 'The AI tutor is not switched on yet.';
  if (status === 422) return ar ? 'لم يستطع المساعد المساعدة. جرّب صياغة أخرى.' : 'The assistant could not help. Try asking another way.';
  return ar ? 'تعذّر الوصول إلى المساعد. حاول مرة أخرى.' : 'Could not reach the assistant. Please try again.';
}
type TutorMessage = { role: 'student' | 'tutor'; text: string; answer?: TutorAnswerDto };
function Tutor() {
  const n = useConnected();
  const { ar } = n;
  const r = useRoleTheme();
  const classes = useApi<Page<ClassDto>>('me/classes?limit=100');
  const status = useApi<AiStatusDto>('ai/status');
  const [classId, setClassId] = useState('');
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [usage, setUsage] = useState<{ used: number; limit: number }>();
  useEffect(() => { setMessages([]); setError(''); }, [classId]);
  if (!classes.data || !status.data) return <Loading error={classes.error ?? status.error} retry={() => { classes.retry(); status.retry(); }} />;
  if (status.data.assistancePaused) return <Card><Txt>{coachingCopy(ar).locked}</Txt></Card>;
  if (!status.data.enabled) return <Empty icon="✨" title={ar ? 'المساعد الذكي غير مفعّل بعد' : 'The AI tutor is not on yet'} text={ar ? 'سيظهر هنا عندما تفعّله المدرسة.' : 'It appears here once your school switches it on.'} />;
  const quota = usage ?? status.data;
  const left = Math.max(0, quota.limit - quota.used);
  const ask = async () => {
    const q = question.trim();
    if (!q || !classId || busy) return;
    const history = messages.slice(-12).map(m => ({ role: m.role, text: m.text.slice(0, 4000) }));
    setMessages(list => [...list, { role: 'student', text: q }]);
    setQuestion(''); setBusy(true); setError('');
    try {
      const answer = await n.api.call<TutorAnswerDto>('ai/tutor/ask', 'POST', { sectionSubjectId: classId, question: q, history, locale: ar ? 'ar' : 'en' });
      setMessages(list => [...list, { role: 'tutor', text: answer.answer, answer }]);
      setUsage(answer.usage);
      haptic();
    } catch (e) {
      setError(aiError(e, ar)); setMessages(list => list.slice(0, -1)); setQuestion(q);
    } finally { setBusy(false); }
  };
  return <>
    <Card accent>
      <Txt style={{ fontSize: 30 }}>✨</Txt>
      <Txt style={{ fontWeight: '800', fontSize: 17 }}>{ar ? 'اسأل مساعدك الذكي' : 'Ask your AI tutor'}</Txt>
      <Txt muted>{ar ? 'يجيب من دروس صفّك المنشورة فقط. في الواجبات يعطيك تلميحات بدل الحل.' : 'It answers only from your class’s published lessons. For homework it gives hints, not answers.'}</Txt>
      <Txt style={{ fontWeight: '700', color: r.from }}>{ar ? `متبقٍ اليوم: ${left} من ${quota.limit}` : `Left today: ${left} of ${quota.limit}`}</Txt>
      <Select label={ar ? 'المادة' : 'Subject'} value={classId} onChange={setClassId}
        options={classes.data.items.map(c => ({ value: c.assignment.id, label: `${ar ? c.subject.nameAr || c.subject.nameEn : c.subject.nameEn || c.subject.nameAr} · ${c.section.name}` }))} />
    </Card>
    {messages.map((m, i) => <Card key={i} index={i} accent={m.role === 'tutor'}>
      <Txt style={{ fontWeight: '700', color: m.role === 'tutor' ? r.from : undefined }}>{m.role === 'tutor' ? (ar ? 'المساعد الذكي' : 'AI tutor') : (ar ? 'أنت' : 'You')}</Txt>
      <Txt>{m.text}</Txt>
      {!!m.answer?.citations.length && <View style={{ gap: 6 }}>
        <Txt muted>{ar ? 'من الدروس:' : 'From the lessons:'}</Txt>
        {m.answer.citations.map((c, j) => <Pressable key={j} accessibilityRole="link" onPress={() => void n.go({ page: 'lessons', id: c.lessonId })}>
          <Txt style={{ color: r.from, fontWeight: '700' }}>📖 {c.title}</Txt></Pressable>)}
      </View>}
    </Card>)}
    {busy && <Txt muted accessibilityLiveRegion="polite">{ar ? 'المساعد يفكّر…' : 'The tutor is thinking…'}</Txt>}
    {!!error && <Card><Txt accessibilityRole="alert">{error}</Txt></Card>}
    {!!classId && <Card>
      <Field label={ar ? 'سؤالك' : 'Your question'} value={question} multiline maxLength={2000} onChangeText={setQuestion} editable={left > 0} />
      <Button disabled={busy || !left || !question.trim()} onPress={() => void ask()}>{ar ? 'اسأل' : 'Ask'}</Button>
      {!!messages.length && <Button secondary disabled={busy} onPress={() => setMessages([])}>{ar ? 'محادثة جديدة' : 'New conversation'}</Button>}
    </Card>}
  </>;
}

/** Opening a lesson counts as starting it; the student marks it finished. */
export function NativeLessonProgress({ lessonId }: { lessonId: string }) {
  const n = useConnected();
  const [progress, setProgress] = useState<LessonProgressDto>();
  useEffect(() => {
    let active = true;
    n.api.call<LessonProgressDto>(`lessons/${lessonId}/progress`, 'PUT', { progress: 50 }).then(p => { if (active) setProgress(p); }, () => undefined);
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId]);
  if (!progress) return null;
  return progress.completedAt ? <Txt style={{ color: '#11683B', fontWeight: '700' }}>✓ {n.ar ? 'أنهيت هذا الدرس' : 'You finished this lesson'}</Txt>
    : <Button onPress={() => void n.run(() => n.api.call<LessonProgressDto>(`lessons/${lessonId}/progress`, 'PUT', { progress: 100 }), setProgress, false)}>✓ {n.ar ? 'أنهيت الدرس' : 'I finished this lesson'}</Button>;
}
