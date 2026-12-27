'use client';
import { Adaptive } from './adaptive';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { ALERT_STATUSES, ATTENDANCE_STATUSES, formatSchoolDate, schoolCalendarDay, skillLevel } from '@wasl/shared';
import type { AlertKind, AlertStatus, AttendanceSheetDto, AttendanceStatus, CatchUpPlanDto, CatchUpPreviewDto, ClassDto, ClassSkillMapDto, DiscussionDetailDto, InterventionDto, PathRuleDto, QuestionAuthorDto, SkillDto, SupportAlertDto, TimetableEntryDto, UserImportResult } from '@wasl/shared';
import { ActionGroup, Badge, Breadcrumbs, Button, Dialog, EmptyState, Icon, Metric, PageHeader, SelectField, Surface, Table, TextAreaField, TextField } from '@/components/design-system';
import { client, useApiSession } from '@/components/connected/session';
import { subjectHue } from '@/components/connected/support';
import { MutationError, RequestState, useSchoolLoad, useSchoolMutation } from '@/components/school/state';

export const staffSupportAreas = ['timetable', 'attendance', 'skills', 'paths', 'catchup', 'alerts', 'discussions', 'import'] as const;
export type StaffSupportArea = typeof staffSupportAreas[number];

const words: Record<string, [string, string]> = {
  timetable: ['الجدول الأسبوعي', 'Timetable'], attendance: ['الحضور والتقدّم', 'Attendance and progress'], skills: ['المهارات', 'Skills'],
  paths: ['مسارات التعلّم', 'Learning paths'], catchup: ['خطط التعويض', 'Catch-up plans'], alerts: ['تنبيهات الدعم المبكر', 'Early support alerts'],
  discussions: ['النقاشات', 'Discussions'], import: ['استيراد الحسابات', 'Import accounts'], overview: ['نظرة عامة', 'Overview'], breadcrumbs: ['مسار التنقل', 'Breadcrumbs'],
  timetableHelp: ['الحصص الأسبوعية لكل شعبة. لا يمكن أن تتداخل حصتان للشعبة نفسها أو للمعلّم نفسه.', 'Weekly periods for each class. A section or a teacher cannot be in two places at once.'],
  timetableView: ['حصصك خلال الأسبوع.', 'Your periods across the week.'],
  attendanceHelp: ['سجّل حضور الحصة، وتابع إنجاز الطلبة للدروس المنشورة.', 'Record attendance for a lesson and follow how students complete published lessons.'],
  skillsHelp: ['حدّد مهارات المادة، واربطها بالأسئلة، وتابع خريطة مهارات الشعبة.', 'Define subject skills, tag questions, and follow the class skill map.'],
  pathsHelp: ['قاعدة لكل مهارة: إذا قلّ مستوى الطالب عن الحدّ، يظهر له الدرس أو المهمة المقترحة.', 'One rule per skill: below the threshold, the student sees the suggested lesson or task.'],
  catchupHelp: ['خطة من الدروس والمهام التي فاتت الطالب، مرتّبة حسب المهارات الأساسية وموزّعة حتى الموعد النهائي.', 'Missed lessons and tasks, foundations first, spread until the deadline.'],
  alertsHelp: ['يفحص الحضور والمواعيد والنتائج المنشورة، وينبّه إلى الطلبة الذين يحتاجون دعمًا.', 'Checks attendance, deadlines and released results to flag students who need support.'],
  discussionsHelp: ['أسئلة الطلبة وردودك داخل كل شعبة.', 'Student questions and your replies in each class.'],
  discussionsAdminHelp: ['تابع نقاشات الشُعب، وأغلق أي نقاش يحتاج إلى إيقاف. المعلّمون والطلبة هم من يكتبون فيها.', 'Follow class discussions and lock any thread that needs to stop. Teachers and students write in them.'],
  moderatorNote: ['بصفتك مديرًا للمدرسة يمكنك إغلاق النقاش أو إعادة فتحه، ولا يمكنك الرد فيه.', 'As a school administrator you can lock or reopen the discussion, but not reply in it.'],
  importHelp: ['ملف CSV بالأعمدة: email, fullName, role, password. كلمة المرور مطلوبة للحسابات الجديدة فقط. لا يُحفظ شيء إذا كان في الملف خطأ.', 'CSV columns: email, fullName, role, password. Passwords are needed only for new accounts. Nothing is saved if any row has an error.'],
  class: ['الشعبة والمادة', 'Class and subject'], choose: ['اختر', 'Choose'], all: ['الكل', 'All'], date: ['التاريخ', 'Date'], save: ['حفظ', 'Save'],
  schoolDateHint: ['يُسجّل الحضور حسب تاريخ المدرسة (Asia/Hebron)، وقد يختلف عن تاريخ جهازك.', 'Attendance uses the school calendar (Asia/Hebron), which may differ from your device date.'],
  student: ['الطالب', 'Student'], status: ['الحالة', 'Status'], note: ['ملاحظة', 'Note'], allPresent: ['الكل حاضر', 'Mark all present'],
  saveAttendance: ['حفظ الحضور', 'Save attendance'], noStudents: ['لا يوجد طلبة نشطون في هذه الشعبة.', 'No active students in this class.'],
  chooseClass: ['اختر شعبة للمتابعة.', 'Choose a class to continue.'], progress: ['إنجاز الدروس', 'Lesson completion'], completed: ['دروس مكتملة', 'Lessons completed'],
  noLessons: ['لا توجد دروس منشورة بعد.', 'No published lessons yet.'], weekday: ['اليوم', 'Day'], starts: ['يبدأ', 'Starts'], ends: ['ينتهي', 'Ends'], room: ['القاعة', 'Room'],
  addPeriod: ['إضافة حصة', 'Add period'], remove: ['حذف', 'Remove'], noPeriods: ['لا توجد حصص بعد.', 'No periods yet.'],
  nameAr: ['الاسم بالعربية', 'Arabic name'], nameEn: ['الاسم بالإنجليزية', 'English name'], code: ['الرمز', 'Code'], description: ['الوصف', 'Description'],
  prerequisites: ['مهارات سابقة مطلوبة', 'Prerequisite skills'], addSkill: ['إضافة مهارة', 'Add skill'], noSkills: ['لا توجد مهارات لهذه المادة بعد.', 'No skills for this subject yet.'],
  tagging: ['ربط الأسئلة بالمهارات', 'Tag questions with skills'], taggingHelp: ['تُحسب مهارات الطالب من علامات الأسئلة المرتبطة عند نشر النتائج.', 'Student skills are computed from tagged questions when results are released.'],
  bank: ['بنك الأسئلة', 'Question bank'], saveTags: ['حفظ الربط', 'Save tags'], noQuestions: ['لا توجد أسئلة في هذا البنك.', 'No questions in this bank.'],
  classMap: ['خريطة مهارات الشعبة', 'Class skill map'], notAssessed: ['لم يُقيَّم', 'Not assessed'],
  skill: ['المهارة', 'Skill'], threshold: ['الحدّ الأدنى (%)', 'Threshold (%)'], lesson: ['الدرس المقترح', 'Suggested lesson'], task: ['المهمة المقترحة', 'Suggested task'],
  none: ['بدون', 'None'], studentNote: ['رسالة للطالب', 'Message for the student'], addRule: ['إضافة قاعدة', 'Add rule'], active: ['مفعّلة', 'Active'], inactive: ['متوقفة', 'Paused'],
  pause: ['إيقاف', 'Pause'], resume: ['تفعيل', 'Resume'], noRules: ['لا توجد قواعد لهذه الشعبة.', 'No rules for this class.'],
  missedFrom: ['بداية الغياب', 'Absent from'], missedTo: ['نهاية الغياب', 'Absent until'], deadline: ['الموعد النهائي', 'Deadline'], studyDays: ['أيام الدراسة', 'Study days'],
  preview: ['معاينة الخطة', 'Preview plan'], create: ['إنشاء الخطة', 'Create plan'], items: ['العناصر', 'Items'], noPlans: ['لا توجد خطط تعويض.', 'No catch-up plans.'],
  complete: ['إكمال', 'Complete'], cancel: ['إلغاء', 'Cancel'], ACTIVE: ['نشطة', 'Active'], COMPLETED: ['مكتملة', 'Completed'], CANCELLED: ['ملغاة', 'Cancelled'],
  scan: ['فحص الآن', 'Scan now'], scanned: ['اكتمل الفحص. تنبيهات جديدة:', 'Scan complete. New alerts:'], noAlerts: ['لا توجد تنبيهات.', 'No alerts.'],
  acknowledge: ['متابعة', 'Acknowledge'], resolve: ['تم الحل', 'Resolve'], reopen: ['إعادة فتح', 'Reopen'], plan: ['خطة تدخّل', 'Intervention plan'],
  goal: ['الهدف', 'Goal'], actions: ['الإجراءات', 'Actions'], followUp: ['موعد المتابعة', 'Follow-up date'], interventions: ['خطط التدخّل', 'Intervention plans'],
  noInterventions: ['لا توجد خطط تدخّل.', 'No intervention plans.'], close: ['إغلاق', 'Close'],
  OPEN: ['جديد', 'Open'], ACKNOWLEDGED: ['قيد المتابعة', 'Acknowledged'], RESOLVED: ['تم الحل', 'Resolved'], PLANNED: ['مخطّطة', 'Planned'], IN_PROGRESS: ['قيد التنفيذ', 'In progress'],
  REPEATED_ABSENCE: ['غياب متكرر', 'Repeated absence'], OVERDUE_WORK: ['مهام متأخرة', 'Overdue work'], FALLING_AVERAGE: ['تراجع في المعدّل', 'Falling average'], LOW_SKILL: ['مهارة ضعيفة', 'Weak skill'],
  PRESENT: ['حاضر', 'Present'], ABSENT: ['غائب', 'Absent'], LATE: ['متأخر', 'Late'], EXCUSED: ['بعذر', 'Excused'],
  newThread: ['نقاش جديد', 'New discussion'], title: ['العنوان', 'Title'], body: ['النص', 'Text'], post: ['نشر', 'Post'], reply: ['ردّك', 'Your reply'], send: ['إرسال', 'Send'],
  lock: ['إغلاق النقاش', 'Lock discussion'], unlock: ['فتح النقاش', 'Unlock discussion'], locked: ['مغلق', 'Locked'], replies: ['ردود', 'replies'], noThreads: ['لا توجد نقاشات.', 'No discussions.'],
  back: ['رجوع', 'Back'], file: ['ملف CSV', 'CSV file'], csv: ['محتوى الملف', 'File content'], check: ['فحص الملف', 'Check file'], apply: ['استيراد', 'Import'],
  line: ['السطر', 'Line'], email: ['البريد', 'Email'], role: ['الدور', 'Role'], outcome: ['النتيجة', 'Outcome'], create_: ['حساب جديد', 'New account'], 'add-membership': ['إضافة عضوية', 'Add membership'],
  skip: ['موجود مسبقًا', 'Already exists'], error: ['خطأ', 'Error'], importDone: ['تم الاستيراد.', 'Import complete.'], importChecked: ['الملف سليم ويمكن استيراده.', 'The file is valid and ready to import.'],
  importErrors: ['صحّح الأسطر التي فيها أخطاء ثم أعد المحاولة. لم يُحفظ شيء.', 'Fix the rows with errors and try again. Nothing was saved.'],
  metricAbsence: ['غيابات في آخر أسبوعين', 'absences in the last two weeks'], metricOverdue: ['مهام لم تُسلَّم بعد موعدها', 'tasks not submitted by the deadline'],
  metricAverage: ['% معدّل النتائج الأخيرة', '% recent average'], metricSkill: ['% في المهارة', '% in the skill'], students: ['الطلبة', 'Students'], openAlerts: ['تنبيهات مفتوحة', 'Open alerts'],
};
const DAYS: [string, string][] = [['الأحد', 'Sunday'], ['الاثنين', 'Monday'], ['الثلاثاء', 'Tuesday'], ['الأربعاء', 'Wednesday'], ['الخميس', 'Thursday'], ['الجمعة', 'Friday'], ['السبت', 'Saturday']];
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

function useCopy() {
  const { locale, user } = useApiSession();
  const ar = locale === 'ar';
  return { ar, locale, role: user?.activeRole, t: (key: string) => words[key]?.[ar ? 0 : 1] ?? key };
}
const className = (c: ClassDto, ar: boolean) => `${ar ? c.subject.nameAr || c.subject.nameEn : c.subject.nameEn || c.subject.nameAr} · ${c.grade.name} · ${c.section.name}`;
function useClasses() {
  const { role } = useCopy();
  return useSchoolLoad(useCallback(async () => role === 'SCHOOL_ADMIN' ? (await client.schoolOverview()).classes : (await client.teacherClasses({ limit: 100 })).items, [role]));
}
function ClassPicker({ classes, value, onChange, optional = false }: { classes: ClassDto[]; value: string; onChange: (id: string) => void; optional?: boolean }) {
  const { t, ar } = useCopy();
  return <SelectField label={t('class')} value={value} onChange={e => onChange(e.target.value)}>
    <option value="">{t(optional ? 'all' : 'choose')}</option>
    {classes.map(c => <option key={c.assignment.id} value={c.assignment.id}>{className(c, ar)}</option>)}
  </SelectField>;
}
function Header({ area, children }: { area: StaffSupportArea; children?: ReactNode }) {
  const { t, role } = useCopy();
  const root = usePathname().split('/')[1];
  const help = area === 'timetable' && role === 'TEACHER' ? 'timetableView'
    : area === 'discussions' && role === 'SCHOOL_ADMIN' ? 'discussionsAdminHelp' : area + 'Help';
  return <><Breadcrumbs label={t('breadcrumbs')} items={[{ title: t('overview'), href: '/' + root }, { title: t(area) }]} />
    <PageHeader title={t(area)} description={t(help)} actions={children} /></>;
}

export function StaffSupport({ area, id, manage = false }: { area: StaffSupportArea; id?: string; manage?: boolean }) {
  switch (area) {
    case 'timetable': return <StaffTimetable manage={manage} />;
    case 'attendance': return <StaffAttendance />;
    case 'skills': return <StaffSkills />;
    case 'paths': return <StaffPaths />;
    case 'catchup': return <StaffCatchUp />;
    case 'alerts': return <StaffAlerts />;
    case 'discussions': return <StaffDiscussions id={id} />;
    case 'import': return <ImportPeople />;
  }
}

// ---------- Timetable ----------
function StaffTimetable({ manage }: { manage: boolean }) {
  const { t, ar } = useCopy();
  const classes = useClasses();
  const load = useSchoolLoad(useCallback(() => client.timetable(), []));
  const mutation = useSchoolMutation();
  const [form, setForm] = useState({ sectionSubjectId: '', weekday: '0', startsAt: '08:00', endsAt: '08:45', room: '' });
  if (!load.data || !classes.data) return <><Header area="timetable" /><Surface><RequestState error={load.error ?? classes.error} retry={() => { load.retry(); classes.retry(); }} /></Surface></>;
  const days = [0, 1, 2, 3, 4, 5, 6].filter(d => d <= 4 || load.data!.some(e => e.slot.weekday === d));
  const add = () => mutation.run(async () => { await client.createTimetableSlot({ sectionSubjectId: form.sectionSubjectId, weekday: Number(form.weekday), startsAt: form.startsAt, endsAt: form.endsAt, room: form.room.trim() || null }); load.retry(); });
  return <><Header area="timetable" />
    <div className="teacher-flow staff-support">
      {manage && <Surface title={t('addPeriod')}><form className="ds-surface-body staff-form-grid" onSubmit={e => { e.preventDefault(); void add(); }}>
        <ClassPicker classes={classes.data} value={form.sectionSubjectId} onChange={v => setForm({ ...form, sectionSubjectId: v })} />
        <SelectField label={t('weekday')} value={form.weekday} onChange={e => setForm({ ...form, weekday: e.target.value })}>{DAYS.map((d, i) => <option key={i} value={i}>{d[ar ? 0 : 1]}</option>)}</SelectField>
        <TextField label={t('starts')} type="time" required value={form.startsAt} onChange={e => setForm({ ...form, startsAt: e.target.value })} />
        <TextField label={t('ends')} type="time" required value={form.endsAt} onChange={e => setForm({ ...form, endsAt: e.target.value })} />
        <TextField label={t('room')} maxLength={60} value={form.room} onChange={e => setForm({ ...form, room: e.target.value })} />
        <ActionGroup><Button type="submit" variant="primary" disabled={mutation.busy || !form.sectionSubjectId}><Icon name="plus" />{t('addPeriod')}</Button></ActionGroup>
        <MutationError error={mutation.error} />
      </form></Surface>}
      {load.data.length ? <div className="sp-week">{days.map(d => <section key={d} className={'sp-day' + (d === new Date().getDay() ? ' today' : '')}>
        <h2>{DAYS[d][ar ? 0 : 1]}</h2>
        <div className="sp-slots">{load.data!.filter(e => e.slot.weekday === d).map((e: TimetableEntryDto) => <article key={e.slot.id} className="sp-slot" style={{ '--hue': subjectHue(e.class.subjectId) } as CSSProperties}>
          <span className="sp-time">{e.slot.startsAt}–{e.slot.endsAt}</span>
          <strong>{ar ? e.class.subjectNameAr : e.class.subjectNameEn}</strong>
          <small>{[e.class.sectionName, e.slot.room, manage ? e.class.teacher?.fullName : null].filter(Boolean).join(' · ')}</small>
          {manage && <Button variant="quiet" className="staff-mini" disabled={mutation.busy} onClick={() => void mutation.run(async () => { await client.deleteTimetableSlot(e.slot.id); load.retry(); })}>{t('remove')}</Button>}
        </article>)}</div>
      </section>)}</div> : <Surface><EmptyState icon="calendar" title={t('noPeriods')} /></Surface>}
    </div></>;
}

// ---------- Attendance and lesson progress ----------
function StaffAttendance() {
  const { t } = useCopy();
  const classes = useClasses();
  const [classId, setClassId] = useState('');
  const [day, setDay] = useState(schoolCalendarDay);
  return <><Header area="attendance" />
    {!classes.data ? <Surface><RequestState error={classes.error} retry={classes.retry} /></Surface> : <div className="teacher-flow staff-support">
      <Surface><div className="ds-surface-body staff-form-grid">
        <ClassPicker classes={classes.data} value={classId} onChange={setClassId} />
        <TextField label={t('date')} hint={t('schoolDateHint')} type="date" max={schoolCalendarDay()} value={day} onChange={e => setDay(e.target.value)} />
      </div></Surface>
      {classId ? <><AttendanceSheet key={classId + day} classId={classId} day={day} /><ClassProgress key={'p' + classId} classId={classId} /></> : <Surface><EmptyState icon="attendance" title={t('chooseClass')} /></Surface>}
    </div>}</>;
}
function AttendanceSheet({ classId, day }: { classId: string; day: string }) {
  const { t, ar } = useCopy();
  const load = useSchoolLoad(useCallback(() => client.attendanceSheet(classId, day), [classId, day]));
  const mutation = useSchoolMutation();
  const [marks, setMarks] = useState<Record<string, { status: AttendanceStatus; note: string }>>({});
  useEffect(() => {
    if (load.data) setMarks(Object.fromEntries(load.data.entries.map(e => [e.student.id, { status: e.record?.status ?? 'PRESENT', note: e.record?.note ?? '' }])));
  }, [load.data]);
  if (!load.data) return <Surface><RequestState error={load.error} retry={load.retry} /></Surface>;
  const sheet: AttendanceSheetDto = load.data;
  if (!sheet.entries.length) return <Surface><EmptyState icon="users" title={t('noStudents')} /></Surface>;
  const counts = ATTENDANCE_STATUSES.map(s => [s, Object.values(marks).filter(m => m.status === s).length] as const);
  const save = () => mutation.run(async () => {
    await client.saveAttendance({ sectionSubjectId: classId, date: day, entries: sheet.entries.map(e => ({ studentId: e.student.id, status: marks[e.student.id]?.status ?? 'PRESENT', note: marks[e.student.id]?.note.trim() || null })) });
    load.retry();
  });
  return <Surface title={formatSchoolDate(ar ? 'ar' : 'en', day)} actions={<ActionGroup compact>{counts.map(([s, n]) => <Badge key={s} tone={s === 'PRESENT' ? 'success' : s === 'ABSENT' ? 'danger' : s === 'LATE' ? 'warning' : 'neutral'}>{t(s)} {n}</Badge>)}</ActionGroup>}>
    <div className="ds-surface-body staff-attendance">
      <ActionGroup><Button onClick={() => setMarks(m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, status: 'PRESENT' }])))}>{t('allPresent')}</Button></ActionGroup>
      <ul className="staff-roll">{sheet.entries.map(e => <li key={e.student.id}>
        <strong><bdi>{e.student.fullName}</bdi></strong>
        <div className="staff-segment" role="radiogroup" aria-label={e.student.fullName}>{ATTENDANCE_STATUSES.map(s => <label key={s} className={'seg-' + s.toLowerCase()}>
          <input type="radio" name={'s-' + e.student.id} checked={marks[e.student.id]?.status === s} onChange={() => setMarks(m => ({ ...m, [e.student.id]: { ...m[e.student.id], status: s } }))} />
          <span>{t(s)}</span></label>)}</div>
        <TextField label={t('note')} maxLength={500} value={marks[e.student.id]?.note ?? ''} onChange={ev => setMarks(m => ({ ...m, [e.student.id]: { ...m[e.student.id], note: ev.target.value } }))} />
      </li>)}</ul>
      <MutationError error={mutation.error} />
      <ActionGroup><Button variant="primary" disabled={mutation.busy} onClick={() => void save()}><Icon name="check" />{t('saveAttendance')}</Button></ActionGroup>
    </div>
  </Surface>;
}
function ClassProgress({ classId }: { classId: string }) {
  const { t } = useCopy();
  const load = useSchoolLoad(useCallback(() => client.classProgress(classId), [classId]));
  if (!load.data) return <Surface title={t('progress')}><RequestState error={load.error} retry={load.retry} /></Surface>;
  const { lessons, students } = load.data;
  return <Surface title={t('progress')}>{!lessons.length ? <EmptyState icon="cap" title={t('noLessons')} /> :
    <Table label={t('progress')} density="compact" columns={[t('student'), t('completed'), ...lessons.map(l => l.title)]}>
      {students.map(s => <tr key={s.student.id}><th scope="row"><bdi>{s.student.fullName}</bdi></th>
        <td><div className="sp-bar staff-bar"><span style={{ '--value': `${s.completed / lessons.length * 100}%` } as CSSProperties} /></div>{s.completed}/{lessons.length}</td>
        {lessons.map(l => <td key={l.id} className={'staff-cell ' + ((s.progress[l.id] ?? 0) >= 100 ? 'done' : (s.progress[l.id] ?? 0) > 0 ? 'started' : '')}>{s.progress[l.id] ? s.progress[l.id] + '%' : '—'}</td>)}
      </tr>)}
    </Table>}</Surface>;
}

// ---------- Skills, tags and the class skill map ----------
function StaffSkills() {
  const { t } = useCopy();
  const classes = useClasses();
  const [classId, setClassId] = useState('');
  const current = classes.data?.find(c => c.assignment.id === classId);
  return <><Header area="skills" />
    {!classes.data ? <Surface><RequestState error={classes.error} retry={classes.retry} /></Surface> : <div className="teacher-flow staff-support">
      <Surface><div className="ds-surface-body staff-form-grid"><ClassPicker classes={classes.data} value={classId} onChange={setClassId} /></div></Surface>
      {current ? <SkillWorkspace key={classId} cls={current} /> : <Surface><EmptyState icon="star" title={t('chooseClass')} /></Surface>}
    </div>}</>;
}
function SkillWorkspace({ cls }: { cls: ClassDto }) {
  const { t, ar } = useCopy();
  const skills = useSchoolLoad(useCallback(() => client.skills({ subjectId: cls.subject.id }), [cls.subject.id]));
  const map = useSchoolLoad(useCallback(() => client.classSkillMap(cls.assignment.id), [cls.assignment.id]));
  const mutation = useSchoolMutation();
  const [form, setForm] = useState({ nameAr: '', nameEn: '', code: '', description: '', prerequisiteIds: [] as string[] });
  const reload = () => { skills.retry(); map.retry(); };
  const add = () => mutation.run(async () => {
    await client.createSkill({ subjectId: cls.subject.id, nameAr: form.nameAr, nameEn: form.nameEn, code: form.code.trim() || null, description: form.description.trim() || null, prerequisiteIds: form.prerequisiteIds });
    setForm({ nameAr: '', nameEn: '', code: '', description: '', prerequisiteIds: [] }); reload();
  });
  const name = (s: SkillDto) => ar ? s.nameAr : s.nameEn;
  return <>
    <div className="teacher-columns">
      <Surface title={t('addSkill')}><form className="ds-surface-body teacher-flow" onSubmit={e => { e.preventDefault(); void add(); }}>
        <TextField label={t('nameAr')} required maxLength={150} dir="rtl" value={form.nameAr} onChange={e => setForm({ ...form, nameAr: e.target.value })} />
        <TextField label={t('nameEn')} required maxLength={150} dir="ltr" value={form.nameEn} onChange={e => setForm({ ...form, nameEn: e.target.value })} />
        <TextField label={t('code')} maxLength={30} value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} />
        <TextAreaField label={t('description')} maxLength={1000} rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
        {!!skills.data?.length && <fieldset className="staff-checks"><legend>{t('prerequisites')}</legend>{skills.data.map(s => <label key={s.id}>
          <input type="checkbox" checked={form.prerequisiteIds.includes(s.id)} onChange={e => setForm({ ...form, prerequisiteIds: e.target.checked ? [...form.prerequisiteIds, s.id] : form.prerequisiteIds.filter(v => v !== s.id) })} />{name(s)}</label>)}</fieldset>}
        <MutationError error={mutation.error} />
        <ActionGroup><Button type="submit" variant="primary" disabled={mutation.busy}><Icon name="plus" />{t('addSkill')}</Button></ActionGroup>
      </form></Surface>
      <Surface title={t('skills')}>{!skills.data ? <RequestState error={skills.error} retry={skills.retry} /> : skills.data.length ?
        <ul className="ds-surface-body staff-skill-list">{skills.data.map(s => <li key={s.id}>
          <span className="staff-skill-icon" aria-hidden="true"><Icon name="star" /></span>
          <div><strong>{s.code ? s.code + ' · ' : ''}{name(s)}</strong>
            {!!s.prerequisiteIds.length && <small>{t('prerequisites')}: {s.prerequisiteIds.map(id => skills.data!.find(v => v.id === id)).filter(Boolean).map(v => name(v!)).join('، ')}</small>}</div>
        </li>)}</ul> : <EmptyState icon="star" title={t('noSkills')} />}</Surface>
    </div>
    {skills.data && skills.data.length > 0 && <QuestionTagging subjectId={cls.subject.id} skills={skills.data} onSaved={map.retry} />}
    <Surface title={t('classMap')}>{!map.data ? <RequestState error={map.error} retry={map.retry} /> : <SkillHeatmap map={map.data} />}</Surface>
  </>;
}
function SkillHeatmap({ map }: { map: ClassSkillMapDto }) {
  const { t, ar } = useCopy();
  if (!map.skills.length || !map.students.length) return <EmptyState icon="star" title={t(map.skills.length ? 'noStudents' : 'noSkills')} />;
  return <Table label={t('classMap')} density="compact" className="staff-heatmap" columns={[t('student'), ...map.skills.map(s => ar ? s.nameAr : s.nameEn)]}>
    {map.students.map(row => <tr key={row.student.id}><th scope="row"><bdi>{row.student.fullName}</bdi></th>
      {map.skills.map(s => { const v = row.scores[s.id]; return <td key={s.id} className={'heat level-' + skillLevel(v)}>{v === null ? t('notAssessed') : Math.round(v) + '%'}</td>; })}
    </tr>)}
  </Table>;
}
function QuestionTagging({ subjectId, skills, onSaved }: { subjectId: string; skills: SkillDto[]; onSaved: () => void }) {
  const { t, ar } = useCopy();
  const banks = useSchoolLoad(useCallback(() => client.questionBanks({ subjectId, limit: 100 }).then(p => p.items), [subjectId]));
  const [bankId, setBankId] = useState('');
  const questions = useSchoolLoad(useCallback(async () => {
    if (!bankId) return [] as { question: QuestionAuthorDto; skillIds: string[] }[];
    const items = (await client.questions(bankId, { limit: 100 })).items;
    return Promise.all(items.map(async question => ({ question, skillIds: (await client.questionSkills(question.id)).skillIds })));
  }, [bankId]));
  const mutation = useSchoolMutation();
  const [tags, setTags] = useState<Record<string, string[]>>({});
  useEffect(() => { if (questions.data) setTags(Object.fromEntries(questions.data.map(q => [q.question.id, q.skillIds]))); }, [questions.data]);
  return <Surface title={t('tagging')} description={t('taggingHelp')}><div className="ds-surface-body teacher-flow">
    {!banks.data ? <RequestState error={banks.error} retry={banks.retry} /> : <SelectField label={t('bank')} value={bankId} onChange={e => setBankId(e.target.value)}>
      <option value="">{t('choose')}</option>{banks.data.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</SelectField>}
    {bankId && (!questions.data ? <RequestState error={questions.error} retry={questions.retry} /> : questions.data.length ? <ul className="staff-tag-list">{questions.data.map(({ question }) => <li key={question.id}>
      <p><bdi>{question.text}</bdi> <Badge>{question.points}</Badge></p>
      <div className="staff-tag-chips">{skills.map(s => { const on = tags[question.id]?.includes(s.id); return <button type="button" key={s.id} aria-pressed={!!on} className={'staff-tag' + (on ? ' on' : '')}
        onClick={() => setTags(v => ({ ...v, [question.id]: on ? v[question.id].filter(x => x !== s.id) : [...(v[question.id] ?? []), s.id] }))}>{ar ? s.nameAr : s.nameEn}</button>; })}</div>
      <Button variant="quiet" disabled={mutation.busy} onClick={() => void mutation.run(async () => { await client.setQuestionSkills(question.id, tags[question.id] ?? []); onSaved(); })}>{t('saveTags')}</Button>
    </li>)}</ul> : <EmptyState icon="edit" title={t('noQuestions')} />)}
    <MutationError error={mutation.error} />
  </div></Surface>;
}

// ---------- Learning path rules ----------
function StaffPaths() {
  const { t, role, ar } = useCopy();
  const classes = useClasses();
  const [classId, setClassId] = useState('');
  const current = classes.data?.find(c => c.assignment.id === classId);
  return <><Header area="paths" />
    {role === 'TEACHER' && <Adaptive ar={ar} lesson={id => '/teacher/lessons/' + id} />}
    {!classes.data ? <Surface><RequestState error={classes.error} retry={classes.retry} /></Surface> : <div className="teacher-flow staff-support">
      <Surface><div className="ds-surface-body staff-form-grid"><ClassPicker classes={classes.data} value={classId} onChange={setClassId} /></div></Surface>
      {current ? <RuleWorkspace key={classId} cls={current} /> : <Surface><EmptyState icon="route" title={t('chooseClass')} /></Surface>}
    </div>}</>;
}
function RuleWorkspace({ cls }: { cls: ClassDto }) {
  const { t, ar } = useCopy();
  const id = cls.assignment.id;
  const data = useSchoolLoad(useCallback(async () => {
    const [rules, skills, units, assessments] = await Promise.all([client.pathRules({ sectionSubjectId: id }), client.skills({ subjectId: cls.subject.id }), client.units({ sectionSubjectId: id, limit: 100 }), client.assessments({ sectionSubjectId: id, limit: 100 })]);
    const lessons = (await Promise.all(units.items.map(u => client.lessons({ unitId: u.id, limit: 100 })))).flatMap(p => p.items);
    return { rules, skills, lessons, assessments: assessments.items };
  }, [id, cls.subject.id]));
  const mutation = useSchoolMutation();
  const [form, setForm] = useState({ skillId: '', threshold: '60', lessonId: '', assessmentId: '', note: '' });
  if (!data.data) return <Surface><RequestState error={data.error} retry={data.retry} /></Surface>;
  const { rules, skills, lessons, assessments } = data.data;
  const skillName = (sid: string) => { const s = skills.find(v => v.id === sid); return s ? (ar ? s.nameAr : s.nameEn) : '—'; };
  const add = () => mutation.run(async () => {
    await client.createPathRule({ sectionSubjectId: id, skillId: form.skillId, threshold: Number(form.threshold), lessonId: form.lessonId || null, assessmentId: form.assessmentId || null, note: form.note.trim() || null });
    setForm({ skillId: '', threshold: '60', lessonId: '', assessmentId: '', note: '' }); data.retry();
  });
  return <div className="teacher-columns">
    <Surface title={t('addRule')}>{!skills.length ? <EmptyState icon="star" title={t('noSkills')} /> : <form className="ds-surface-body teacher-flow" onSubmit={e => { e.preventDefault(); void add(); }}>
      <SelectField label={t('skill')} required value={form.skillId} onChange={e => setForm({ ...form, skillId: e.target.value })}><option value="">{t('choose')}</option>{skills.map(s => <option key={s.id} value={s.id}>{ar ? s.nameAr : s.nameEn}</option>)}</SelectField>
      <TextField label={t('threshold')} type="number" min={1} max={100} required value={form.threshold} onChange={e => setForm({ ...form, threshold: e.target.value })} />
      <SelectField label={t('lesson')} value={form.lessonId} onChange={e => setForm({ ...form, lessonId: e.target.value })}><option value="">{t('none')}</option>{lessons.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}</SelectField>
      <SelectField label={t('task')} value={form.assessmentId} onChange={e => setForm({ ...form, assessmentId: e.target.value })}><option value="">{t('none')}</option>{assessments.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}</SelectField>
      <TextAreaField label={t('studentNote')} maxLength={1000} rows={2} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
      <MutationError error={mutation.error} />
      <ActionGroup><Button type="submit" variant="primary" disabled={mutation.busy}><Icon name="plus" />{t('addRule')}</Button></ActionGroup>
    </form>}</Surface>
    <Surface title={t('paths')}>{rules.length ? <ul className="ds-surface-body staff-rules">{rules.map((r: PathRuleDto) => <li key={r.id} className={r.active ? '' : 'paused'}>
      <div><strong>{skillName(r.skillId)}</strong><small>{ar ? `أقل من ${r.threshold}%` : `Below ${r.threshold}%`} → {[lessons.find(l => l.id === r.lessonId)?.title, assessments.find(a => a.id === r.assessmentId)?.title, r.note].filter(Boolean).join(' · ')}</small></div>
      <Badge tone={r.active ? 'success' : 'neutral'}>{t(r.active ? 'active' : 'inactive')}</Badge>
      <Button variant="quiet" disabled={mutation.busy} onClick={() => void mutation.run(async () => { await client.updatePathRule(r.id, { active: !r.active }); data.retry(); })}>{t(r.active ? 'pause' : 'resume')}</Button>
    </li>)}</ul> : <EmptyState icon="route" title={t('noRules')} />}</Surface>
  </div>;
}

// ---------- Catch-up plans ----------
function StaffCatchUp() {
  const { t } = useCopy();
  const classes = useClasses();
  const [classId, setClassId] = useState('');
  return <><Header area="catchup" />
    {!classes.data ? <Surface><RequestState error={classes.error} retry={classes.retry} /></Surface> : <div className="teacher-flow staff-support">
      <Surface><div className="ds-surface-body staff-form-grid"><ClassPicker classes={classes.data} value={classId} onChange={setClassId} /></div></Surface>
      {classId ? <CatchUpWorkspace key={classId} classId={classId} /> : <Surface><EmptyState icon="clock" title={t('chooseClass')} /></Surface>}
    </div>}</>;
}
function CatchUpWorkspace({ classId }: { classId: string }) {
  const { t, ar, locale } = useCopy();
  const roster = useSchoolLoad(useCallback(() => client.roster(classId, { limit: 100 }).then(p => p.items), [classId]));
  const plans = useSchoolLoad(useCallback(() => client.catchUpPlans({ sectionSubjectId: classId }), [classId]));
  const mutation = useSchoolMutation();
  const [form, setForm] = useState({ studentId: '', missedFrom: addDays(today(), -7), missedTo: addDays(today(), -1), deadline: addDays(today(), 14), studyDays: [0, 1, 2, 3, 4], note: '' });
  const [preview, setPreview] = useState<CatchUpPreviewDto>();
  const input = { sectionSubjectId: classId, studentId: form.studentId, missedFrom: form.missedFrom, missedTo: form.missedTo, deadline: form.deadline, studyDays: form.studyDays, note: form.note.trim() || null };
  const set = (patch: Partial<typeof form>) => { setForm({ ...form, ...patch }); setPreview(undefined); };
  return <>
    <Surface title={t('create')}><form className="ds-surface-body teacher-flow" onSubmit={e => { e.preventDefault(); void mutation.run(async () => setPreview(await client.previewCatchUpPlan(input))); }}>
      <div className="staff-form-grid">
        {!roster.data ? <RequestState error={roster.error} retry={roster.retry} /> : <SelectField label={t('student')} required value={form.studentId} onChange={e => set({ studentId: e.target.value })}>
          <option value="">{t('choose')}</option>{roster.data.map(r => <option key={r.student.id} value={r.student.id}>{r.student.fullName}</option>)}</SelectField>}
        <TextField label={t('missedFrom')} type="date" required value={form.missedFrom} onChange={e => set({ missedFrom: e.target.value })} />
        <TextField label={t('missedTo')} type="date" required value={form.missedTo} onChange={e => set({ missedTo: e.target.value })} />
        <TextField label={t('deadline')} type="date" required value={form.deadline} onChange={e => set({ deadline: e.target.value })} />
      </div>
      <fieldset className="staff-checks"><legend>{t('studyDays')}</legend>{DAYS.map((d, i) => <label key={i}><input type="checkbox" checked={form.studyDays.includes(i)}
        onChange={e => set({ studyDays: e.target.checked ? [...form.studyDays, i] : form.studyDays.filter(v => v !== i) })} />{d[ar ? 0 : 1]}</label>)}</fieldset>
      <TextAreaField label={t('note')} maxLength={1000} rows={2} value={form.note} onChange={e => set({ note: e.target.value })} />
      <MutationError error={mutation.error} />
      <ActionGroup><Button type="submit" disabled={mutation.busy || !form.studentId || !form.studyDays.length}>{t('preview')}</Button>
        {preview && <Button variant="primary" disabled={mutation.busy} onClick={() => void mutation.run(async () => { await client.createCatchUpPlan(input); setPreview(undefined); plans.retry(); })}><Icon name="check" />{t('create')}</Button>}</ActionGroup>
      {preview && <ol className="staff-preview">{preview.items.map(i => <li key={i.position}><time dateTime={i.dueOn}>{formatSchoolDate(locale, i.dueOn)}</time><span aria-hidden="true">{i.kind === 'LESSON' ? '📖' : '✏️'}</span>{i.title}</li>)}</ol>}
    </form></Surface>
    <Surface title={t('catchup')}>{!plans.data ? <RequestState error={plans.error} retry={plans.retry} /> : plans.data.length ? <ul className="ds-surface-body staff-plans">{plans.data.map((p: CatchUpPlanDto) => {
      const done = p.items.filter(i => i.doneAt).length;
      return <li key={p.id}>
        <div><strong><bdi>{p.student.fullName}</bdi></strong><small>{t('deadline')}: {formatSchoolDate(locale, p.deadline)} · {t('items')}: {done}/{p.items.length}</small>
          <div className="sp-bar staff-bar"><span style={{ '--value': `${p.items.length ? done / p.items.length * 100 : 0}%` } as CSSProperties} /></div></div>
        <Badge tone={p.status === 'ACTIVE' ? 'warning' : p.status === 'COMPLETED' ? 'success' : 'neutral'}>{t(p.status)}</Badge>
        {p.status === 'ACTIVE' && <ActionGroup compact>
          <Button variant="quiet" disabled={mutation.busy} onClick={() => void mutation.run(async () => { await client.setCatchUpPlanStatus(p.id, 'COMPLETED'); plans.retry(); })}>{t('complete')}</Button>
          <Button variant="quiet" disabled={mutation.busy} onClick={() => void mutation.run(async () => { await client.setCatchUpPlanStatus(p.id, 'CANCELLED'); plans.retry(); })}>{t('cancel')}</Button>
        </ActionGroup>}
      </li>;
    })}</ul> : <EmptyState icon="clock" title={t('noPlans')} />}</Surface>
  </>;
}

// ---------- Early support alerts and interventions ----------
const metricKey: Record<AlertKind, string> = { REPEATED_ABSENCE: 'metricAbsence', OVERDUE_WORK: 'metricOverdue', FALLING_AVERAGE: 'metricAverage', LOW_SKILL: 'metricSkill' };
function StaffAlerts() {
  const { t, ar, locale, role } = useCopy();
  const classes = useClasses();
  const [classId, setClassId] = useState('');
  const [status, setStatus] = useState<AlertStatus | ''>('');
  const alerts = useSchoolLoad(useCallback(() => client.supportAlerts({ ...(classId ? { sectionSubjectId: classId } : {}), ...(status ? { status } : {}) }), [classId, status]));
  const interventions = useSchoolLoad(useCallback(() => client.interventions(classId ? { sectionSubjectId: classId } : {}), [classId]));
  const mutation = useSchoolMutation();
  const [scanned, setScanned] = useState<number>();
  const [planFor, setPlanFor] = useState<SupportAlertDto>();
  const openCount = useMemo(() => alerts.data?.filter(a => a.status === 'OPEN').length ?? 0, [alerts.data]);
  const reload = () => { alerts.retry(); interventions.retry(); };
  return <><Header area="alerts">{role === 'TEACHER' || role === 'SCHOOL_ADMIN' ? <Button variant="primary" disabled={mutation.busy}
    onClick={() => void mutation.run(async () => { const r = await client.scanSupportAlerts(classId || undefined); setScanned(r.created); reload(); })}><Icon name="flag" />{t('scan')}</Button> : null}</Header>
    {!classes.data ? <Surface><RequestState error={classes.error} retry={classes.retry} /></Surface> : <div className="teacher-flow staff-support">
      <div className="teacher-metrics"><Metric icon="flag" tone="warning" label={t('openAlerts')} value={String(openCount)} /><Metric icon="users" label={t('interventions')} value={String(interventions.data?.length ?? 0)} /></div>
      <Surface><div className="ds-surface-body staff-form-grid">
        <ClassPicker classes={classes.data} value={classId} onChange={setClassId} optional />
        <SelectField label={t('status')} value={status} onChange={e => setStatus(e.target.value as AlertStatus | '')}><option value="">{t('all')}</option>{ALERT_STATUSES.map(s => <option key={s} value={s}>{t(s)}</option>)}</SelectField>
      </div>{scanned !== undefined && <p className="ds-surface-body staff-scanned" role="status">{t('scanned')} {scanned}</p>}<MutationError error={mutation.error} /></Surface>
      <Surface title={t('alerts')}>{!alerts.data ? <RequestState error={alerts.error} retry={alerts.retry} /> : alerts.data.length ? <ul className="ds-surface-body staff-alerts">{alerts.data.map(a => <li key={a.id} className={'alert-' + a.kind.toLowerCase() + ' status-' + a.status.toLowerCase()}>
        <span className="staff-alert-icon" aria-hidden="true"><Icon name={a.kind === 'REPEATED_ABSENCE' ? 'attendance' : a.kind === 'OVERDUE_WORK' ? 'clock' : a.kind === 'LOW_SKILL' ? 'star' : 'flag'} /></span>
        <div><strong>{t(a.kind)} · <bdi>{a.student.fullName}</bdi></strong>
          <small>{ar ? a.class.subjectNameAr : a.class.subjectNameEn} · {a.class.sectionName} · {Math.round(a.metric * 10) / 10} {t(metricKey[a.kind])} · {formatSchoolDate(locale, a.createdAt)}</small></div>
        <Badge tone={a.status === 'OPEN' ? 'danger' : a.status === 'ACKNOWLEDGED' ? 'warning' : 'success'}>{t(a.status)}</Badge>
        <ActionGroup compact>
          {a.status !== 'RESOLVED' && <Button variant="quiet" onClick={() => setPlanFor(a)}>{t('plan')}</Button>}
          {a.status === 'OPEN' && <Button variant="quiet" disabled={mutation.busy} onClick={() => void mutation.run(async () => { await client.setSupportAlertStatus(a.id, 'ACKNOWLEDGED'); reload(); })}>{t('acknowledge')}</Button>}
          <Button variant="quiet" disabled={mutation.busy} onClick={() => void mutation.run(async () => { await client.setSupportAlertStatus(a.id, a.status === 'RESOLVED' ? 'OPEN' : 'RESOLVED'); reload(); })}>{t(a.status === 'RESOLVED' ? 'reopen' : 'resolve')}</Button>
        </ActionGroup>
      </li>)}</ul> : <EmptyState icon="flag" title={t('noAlerts')} />}</Surface>
      <Surface title={t('interventions')}>{!interventions.data ? <RequestState error={interventions.error} retry={interventions.retry} /> : interventions.data.length ? <ul className="ds-surface-body staff-plans">{interventions.data.map((v: InterventionDto) => <li key={v.id}>
        <div><strong><bdi>{v.student.fullName}</bdi> · {v.goal}</strong><small>{v.actions}{v.followUpOn ? ' · ' + t('followUp') + ': ' + formatSchoolDate(locale, v.followUpOn) : ''} · {v.teacher.fullName}</small></div>
        <SelectField label={t('status')} value={v.status} disabled={mutation.busy} onChange={e => void mutation.run(async () => { await client.updateIntervention(v.id, { status: e.target.value as InterventionDto['status'] }); interventions.retry(); })}>
          {(['PLANNED', 'IN_PROGRESS', 'COMPLETED'] as const).map(s => <option key={s} value={s}>{t(s)}</option>)}</SelectField>
      </li>)}</ul> : <EmptyState icon="users" title={t('noInterventions')} />}</Surface>
    </div>}
    {planFor && <InterventionDialog alert={planFor} onClose={() => setPlanFor(undefined)} onSaved={() => { setPlanFor(undefined); reload(); }} />}
  </>;
}
function InterventionDialog({ alert, onClose, onSaved }: { alert: SupportAlertDto; onClose: () => void; onSaved: () => void }) {
  const { t } = useCopy();
  const mutation = useSchoolMutation();
  const [form, setForm] = useState({ goal: '', actions: '', followUpOn: addDays(today(), 7) });
  return <Dialog title={t('plan') + ' · ' + alert.student.fullName} closeLabel={t('close')} onClose={onClose} busy={mutation.busy}>
    <form className="teacher-flow" onSubmit={e => { e.preventDefault(); void mutation.run(async () => { await client.createIntervention({ sectionSubjectId: alert.sectionSubjectId, studentId: alert.student.id, alertId: alert.id, goal: form.goal, actions: form.actions, followUpOn: form.followUpOn || null }); onSaved(); }); }}>
      <TextField label={t('goal')} required maxLength={1000} value={form.goal} onChange={e => setForm({ ...form, goal: e.target.value })} />
      <TextAreaField label={t('actions')} required maxLength={4000} rows={3} value={form.actions} onChange={e => setForm({ ...form, actions: e.target.value })} />
      <TextField label={t('followUp')} type="date" value={form.followUpOn} onChange={e => setForm({ ...form, followUpOn: e.target.value })} />
      <MutationError error={mutation.error} />
      <ActionGroup><Button onClick={onClose} disabled={mutation.busy}>{t('cancel')}</Button><Button type="submit" variant="primary" disabled={mutation.busy}>{t('save')}</Button></ActionGroup>
    </form>
  </Dialog>;
}

// ---------- Discussions (teacher moderation) ----------
function StaffDiscussions({ id }: { id?: string }) {
  const { t, ar, role } = useCopy();
  const classes = useClasses();
  const [classId, setClassId] = useState('');
  const canPost = role !== 'SCHOOL_ADMIN';
  const list = useSchoolLoad(useCallback(() => client.discussions({ limit: 50, ...(classId ? { sectionSubjectId: classId } : {}) }), [classId]));
  const mutation = useSchoolMutation();
  const [form, setForm] = useState({ sectionSubjectId: '', title: '', body: '' });
  const root = usePathname().split('/')[1];
  if (id) return <ThreadView id={id} back={'/' + root + '/discussions'} />;
  const names = new Map((classes.data ?? []).map(c => [c.assignment.id, className(c, ar)]));
  return <><Header area="discussions" />
    <div className="teacher-flow staff-support">
      {classes.data && canPost && <Surface title={t('newThread')}><form className="ds-surface-body teacher-flow" onSubmit={e => { e.preventDefault(); void mutation.run(async () => { await client.createDiscussion(form); setForm({ sectionSubjectId: '', title: '', body: '' }); list.retry(); }); }}>
        <ClassPicker classes={classes.data} value={form.sectionSubjectId} onChange={v => setForm({ ...form, sectionSubjectId: v })} />
        <TextField label={t('title')} required maxLength={200} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
        <TextAreaField label={t('body')} required maxLength={5000} rows={3} value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} />
        <MutationError error={mutation.error} />
        <ActionGroup><Button type="submit" variant="primary" disabled={mutation.busy || !form.sectionSubjectId}>{t('post')}</Button></ActionGroup>
      </form></Surface>}
      <Surface>{classes.data && <div className="ds-surface-body staff-form-grid"><ClassPicker classes={classes.data} value={classId} onChange={setClassId} optional /></div>}
        {!list.data ? <RequestState error={list.error} retry={list.retry} /> : list.data.items.length ? <ul className="ds-surface-body staff-threads">{list.data.items.map(d => <li key={d.id}>
          <Link href={`/${root}/discussions/${d.id}`}><strong>{d.title}</strong></Link>
          <small>{names.get(d.sectionSubjectId) ?? ''} · <bdi>{d.author.fullName}</bdi> · {d.postCount} {t('replies')}</small>
          {d.locked && <Badge>{t('locked')}</Badge>}
        </li>)}</ul> : <EmptyState icon="chat" title={t('noThreads')} />}</Surface>
    </div></>;
}
function ThreadView({ id, back }: { id: string; back: string }) {
  const { t, locale, role } = useCopy();
  const moderatorOnly = role === 'SCHOOL_ADMIN';
  const load = useSchoolLoad(useCallback(() => client.discussion(id), [id]));
  const mutation = useSchoolMutation();
  const [reply, setReply] = useState('');
  const data: DiscussionDetailDto | undefined = load.data;
  return <><Breadcrumbs label={t('breadcrumbs')} items={[{ title: t('discussions'), href: back }, { title: data?.discussion.title ?? '…' }]} />
    <PageHeader title={data?.discussion.title ?? t('discussions')} actions={<>
      <Link className="ds-button ds-button-secondary" href={back}><Icon name="back" />{t('back')}</Link>
      {data && <Button disabled={mutation.busy} onClick={() => void mutation.run(async () => { await client.lockDiscussion(id, !data.discussion.locked); load.retry(); })}>{t(data.discussion.locked ? 'unlock' : 'lock')}</Button>}
    </>} />
    {!data ? <Surface><RequestState error={load.error} retry={load.retry} /></Surface> : <div className="teacher-flow">
      <ul className="sp-conversation">{[{ id: data.discussion.id, author: data.discussion.author, body: data.discussion.body, createdAt: data.discussion.createdAt, authorRole: 'STUDENT' }, ...data.posts].map(p => <li key={p.id} className={'sp-bubble' + (p.authorRole === 'TEACHER' ? ' teacher' : '')}>
        <header><strong><bdi>{p.author.fullName}</bdi></strong><time dateTime={p.createdAt}>{formatSchoolDate(locale, p.createdAt, true)}</time></header><p>{p.body}</p></li>)}</ul>
      {moderatorOnly && <Surface><p className="ds-surface-body">{t('moderatorNote')}</p><MutationError error={mutation.error} /></Surface>}
      {!data.discussion.locked && !moderatorOnly && <Surface><form className="ds-surface-body teacher-flow" onSubmit={e => { e.preventDefault(); void mutation.run(async () => { await client.replyToDiscussion(id, reply); setReply(''); load.retry(); }); }}>
        <TextAreaField label={t('reply')} required maxLength={5000} rows={3} value={reply} onChange={e => setReply(e.target.value)} />
        <MutationError error={mutation.error} />
        <ActionGroup><Button type="submit" variant="primary" disabled={mutation.busy}>{t('send')}</Button></ActionGroup>
      </form></Surface>}
    </div>}</>;
}

// ---------- Deadline load (assessment editor) ----------
/** Warns when the class section already has deadlines close to the chosen day. Counts only. */
export function DeadlineLoad({ classId, due }: { classId: string; due: string }) {
  const { ar } = useCopy();
  const day = /^\d{4}-\d{2}-\d{2}/.test(due) ? due.slice(0, 10) : '';
  const [check, setCheck] = useState<{ key: string; sameDay: number; sameWeek: number; warning: boolean }>();
  useEffect(() => {
    if (!classId || !day) return;
    let active = true;
    const key = classId + day;
    const timer = window.setTimeout(() => { client.scheduleCheck(classId, day).then(r => { if (active) setCheck({ key, ...r }); }, () => undefined); }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [classId, day]);
  if (!check || check.key !== classId + day || !check.warning) return null;
  return <div className="ds-feedback ds-tone-warning staff-deadline" role="status"><Icon name="calendar" /><div>{ar
    ? `انتبه: لدى هذه الشعبة ${check.sameDay} تقييم في اليوم نفسه و${check.sameWeek} خلال ثلاثة أيام قبله وبعده. فكّر في موعد آخر.`
    : `Heads up: this section already has ${check.sameDay} assessment(s) due that day and ${check.sameWeek} within three days. Consider another date.`}</div></div>;
}

// ---------- CSV import (school administrators) ----------
function ImportPeople() {
  const { t } = useCopy();
  const mutation = useSchoolMutation();
  const [csv, setCsv] = useState('email,fullName,role,password\n');
  const [result, setResult] = useState<UserImportResult>();
  const run = (dryRun: boolean) => mutation.run(async () => setResult(await client.importUsers({ csv, dryRun })), dryRun ? 'saved' : 'saved');
  return <><Header area="import" />
    <div className="teacher-flow staff-support">
      <Surface><div className="ds-surface-body teacher-flow">
        <TextField label={t('file')} type="file" accept=".csv,text/csv" onChange={e => { const f = e.target.files?.[0]; if (f) void f.text().then(text => { setCsv(text); setResult(undefined); }); }} />
        <TextAreaField label={t('csv')} rows={8} dir="ltr" className="staff-csv" value={csv} onChange={e => { setCsv(e.target.value); setResult(undefined); }} />
        <MutationError error={mutation.error} />
        <ActionGroup><Button disabled={mutation.busy} onClick={() => void run(true)}>{t('check')}</Button>
          <Button variant="primary" disabled={mutation.busy || !result || result.applied || result.errors > 0} onClick={() => void run(false)}><Icon name="upload" />{t('apply')}</Button></ActionGroup>
      </div></Surface>
      {result && <Surface title={t(result.applied ? 'importDone' : result.errors ? 'importErrors' : 'importChecked')}>
        <div className="ds-surface-body"><ActionGroup compact><Badge tone="success">{t('create_')} {result.created}</Badge><Badge tone="success">{t('add-membership')} {result.memberships}</Badge><Badge>{t('skip')} {result.skipped}</Badge><Badge tone={result.errors ? 'danger' : 'neutral'}>{t('error')} {result.errors}</Badge></ActionGroup></div>
        <Table label={t('import')} density="compact" columns={[t('line'), t('email'), t('role'), t('outcome')]}>
          {result.rows.map(r => <tr key={r.line} className={r.outcome === 'error' ? 'staff-row-error' : ''}><th scope="row">{r.line}</th><td dir="ltr">{r.email}</td><td>{r.role}</td>
            <td><Badge tone={r.outcome === 'error' ? 'danger' : r.outcome === 'skip' ? 'neutral' : 'success'}>{t(r.outcome === 'create' ? 'create_' : r.outcome)}</Badge>{r.message ? ' ' + r.message : ''}</td></tr>)}
        </Table>
      </Surface>}
    </div></>;
}
