'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AI_QUESTION_TYPES } from '@wasl/shared';
import type { AiDifficulty, AiQuestionDraftDto, AiQuestionType, AiRubricDto, AiStatusDto, AiSummaryDto, AiUsageDto, ClassDto, LessonDto, QuestionBankDto } from '@wasl/shared';
import { ActionGroup, Badge, Breadcrumbs, Button, EmptyState, Feedback, Icon, PageHeader, SelectField, Surface, Table, TextAreaField, TextField } from '@/components/design-system';
import { client, useApiSession } from '@/components/connected/session';
import { RequestState, useSchoolLoad } from '@/components/school/state';
import { aiErrorText } from '@/components/connected/tutor';
import { path } from './model';

type Tab = 'questions' | 'summary' | 'rubric';
const words: Record<string, [string, string]> = {
  title: ['أدوات الذكاء الاصطناعي', 'AI tools'], overview: ['نظرة عامة', 'Overview'], breadcrumbs: ['مسار التنقل', 'Breadcrumbs'],
  help: ['مسودّات من دروسك تراجعها وتعدّلها قبل أي استخدام. لا يُحفظ أو يُنشر شيء إلا بقرارك.', 'Drafts from your lessons that you review and edit before any use. Nothing is saved or published unless you choose.'],
  questions: ['توليد أسئلة', 'Draft questions'], summary: ['ملخّص درس', 'Lesson summary'], rubric: ['سلّم تصحيح', 'Grading rubric'],
  off: ['المساعد الذكي غير مفعّل بعد', 'The AI assistant is not on yet'], offHelp: ['يحتاج تفعيل خدمة الذكاء الاصطناعي في الخادم.', 'The AI service needs to be switched on for the server.'],
  quota: ['متبقٍ اليوم', 'Left today'], of: ['من', 'of'],
  class: ['الشعبة والمادة', 'Class and subject'], choose: ['اختر', 'Choose'], lessons: ['الدروس', 'Lessons'], lesson: ['الدرس', 'Lesson'],
  noLessons: ['لا توجد دروس في هذه الشعبة بعد.', 'This class has no lessons yet.'], draft: ['مسودّة', 'Draft'], ARCHIVED: ['مؤرشف', 'Archived'],
  true: ['صحيح', 'True'], false: ['خطأ', 'False'],
  count: ['عدد الأسئلة', 'Number of questions'], types: ['أنواع الأسئلة', 'Question types'], difficulty: ['المستوى', 'Difficulty'],
  easy: ['سهل', 'Easy'], medium: ['متوسط', 'Medium'], hard: ['صعب', 'Hard'], focus: ['تركيز (اختياري)', 'Focus (optional)'],
  focusHint: ['مثال: المفاهيم الأساسية، أو مهارة معيّنة.', 'For example: the key ideas, or one skill.'],
  generate: ['توليد', 'Generate'], working: ['جارٍ التوليد…', 'Generating…'],
  MULTIPLE_CHOICE: ['اختيار من متعدد', 'Multiple choice'], TRUE_FALSE: ['صح أو خطأ', 'True or false'], SHORT_ANSWER: ['إجابة قصيرة', 'Short answer'], ESSAY: ['مقالي', 'Essay'],
  points: ['العلامة', 'Points'], explanation: ['التوضيح', 'Explanation'], from: ['من درس', 'From lesson'], accepted: ['الإجابة المقبولة', 'Accepted answer'],
  select: ['اختيار', 'Select'], bank: ['بنك الأسئلة', 'Question bank'], newBank: ['بنك جديد…', 'New bank…'], bankName: ['اسم البنك الجديد', 'New bank name'],
  save: ['حفظ المختار في البنك', 'Save selected to the bank'], saved: ['تم حفظ الأسئلة في البنك.', 'Questions saved to the bank.'], openBank: ['فتح الأسئلة', 'Open questions'],
  reviewNote: ['راجع كل سؤال وعدّله قبل الحفظ. الأسئلة المحفوظة لا تظهر للطلبة إلا ضمن تقييم تنشره أنت.', 'Review and edit each question before saving. Saved questions reach students only inside an assessment you publish.'],
  keyPoints: ['النقاط الرئيسية', 'Key points'], vocabulary: ['المصطلحات', 'Vocabulary'], term: ['المصطلح', 'Term'], meaning: ['المعنى', 'Meaning'],
  copy: ['نسخ', 'Copy'], copied: ['تم النسخ.', 'Copied.'],
  task: ['وصف المهمة', 'Task description'], taskHint: ['ما الذي سيُنتجه الطالب؟ مثال: فقرة عن الكسور مع مثالين.', 'What will the student produce? e.g. a paragraph on fractions with two examples.'],
  total: ['العلامة الكلّية', 'Total points'], optionalLessons: ['دروس مرتبطة (اختياري، حتى ١٠)', 'Related lessons (optional, up to 10)'],
  criterion: ['المعيار', 'Criterion'], levels: ['المستويات', 'Levels'], maxSelected: ['اختر حتى ٢٠ درسًا.', 'Choose up to 20 lessons.'],
};

function useCopy() {
  const { locale, user } = useApiSession();
  const ar = locale === 'ar';
  return { ar, locale, userId: user?.id ?? '', t: (key: string) => words[key]?.[ar ? 0 : 1] ?? key };
}
const subjectOf = (c: ClassDto, ar: boolean) => (ar ? c.subject.nameAr || c.subject.nameEn : c.subject.nameEn || c.subject.nameAr);
const classLabel = (c: ClassDto, ar: boolean) => `${subjectOf(c, ar)} · ${c.grade.name} · ${c.section.name}`;

/** Teacher AI tools: draft questions, lesson summaries and rubrics from the teacher's own lessons, for review. */
export function TeacherAiTools() {
  const { t } = useCopy();
  const [tab, setTab] = useState<Tab>('questions');
  const status = useSchoolLoad(useCallback(() => client.aiStatus(), []));
  const classes = useSchoolLoad(useCallback(async () => (await client.teacherClasses({ limit: 100 })).items, []));
  const [usage, setUsage] = useState<AiUsageDto>();
  const header = <><Breadcrumbs label={t('breadcrumbs')} items={[{ title: t('overview'), href: path('dashboard') }, { title: t('title') }]} />
    <PageHeader title={t('title')} description={t('help')} /></>;
  if (!status.data || !classes.data) return <>{header}<Surface><RequestState error={status.error ?? classes.error} retry={() => { status.retry(); classes.retry(); }} /></Surface></>;
  if (!status.data.enabled) return <>{header}<Surface><EmptyState icon="sparkle" title={t('off')} description={t('offHelp')} /></Surface></>;
  const current: AiStatusDto = { ...status.data, ...usage };
  const props = { classes: classes.data, status: current, onUsage: setUsage };
  return <>{header}
    <div className="teacher-flow ai-tools">
      <div className="ai-tabs" role="tablist" aria-label={t('title')}>
        {(['questions', 'summary', 'rubric'] as const).map(key => <button key={key} type="button" role="tab" id={'ai-tab-' + key} aria-controls={'ai-panel-' + key}
          aria-selected={tab === key} onClick={() => setTab(key)}>{t(key)}</button>)}
      </div>
      <Badge tone={current.used >= current.limit ? 'warning' : 'neutral'}>{t('quota')}: {Math.max(0, current.limit - current.used)} {t('of')} {current.limit}</Badge>
      <div role="tabpanel" id={'ai-panel-' + tab} aria-labelledby={'ai-tab-' + tab}>
        {tab === 'questions' ? <QuestionsTool {...props} /> : tab === 'summary' ? <SummaryTool {...props} /> : <RubricTool {...props} />}
      </div>
    </div></>;
}
type ToolProps = { classes: ClassDto[]; status: AiStatusDto; onUsage: (u: AiUsageDto) => void };

/** One class, then its lessons (all statuses: teachers prepare drafts too). */
function useClassLessons(classId: string) {
  const [lessons, setLessons] = useState<LessonDto[]>();
  useEffect(() => {
    setLessons(undefined);
    if (!classId) return;
    let active = true;
    (async () => {
      const units = (await client.units({ sectionSubjectId: classId, limit: 100 })).items;
      const order = new Map(units.map((u, i) => [u.id, i]));
      const rows = (await client.lessons({ limit: 100 })).items.filter(l => order.has(l.unitId))
        .sort((a, b) => order.get(a.unitId)! - order.get(b.unitId)! || a.order - b.order);
      if (active) setLessons(rows);
    })().catch(() => { if (active) setLessons([]); });
    return () => { active = false; };
  }, [classId]);
  return lessons;
}
function ClassSelect({ classes, value, onChange }: { classes: ClassDto[]; value: string; onChange: (v: string) => void }) {
  const { t, ar } = useCopy();
  return <SelectField label={t('class')} value={value} onChange={e => onChange(e.target.value)}>
    <option value="">{t('choose')}</option>
    {classes.map(c => <option key={c.assignment.id} value={c.assignment.id}>{classLabel(c, ar)}</option>)}
  </SelectField>;
}
function LessonChecks({ lessons, selected, onChange, max, legend }: { lessons: LessonDto[]; selected: string[]; onChange: (ids: string[]) => void; max: number; legend: string }) {
  const { t } = useCopy();
  if (!lessons.length) return <p className="ai-note">{t('noLessons')}</p>;
  return <fieldset className="ai-lessons"><legend>{legend}</legend>
    {lessons.map(l => <label key={l.id}><input type="checkbox" checked={selected.includes(l.id)}
      disabled={!selected.includes(l.id) && selected.length >= max}
      onChange={e => onChange(e.target.checked ? [...selected, l.id] : selected.filter(id => id !== l.id))} />
      <span>{l.title}</span>{l.status !== 'PUBLISHED' && <Badge>{t(l.status === 'DRAFT' ? 'draft' : 'ARCHIVED')}</Badge>}</label>)}
  </fieldset>;
}
function useAiCall(onUsage: (u: AiUsageDto) => void) {
  const { ar } = useCopy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const run = async <T extends { usage: AiUsageDto }>(work: () => Promise<T>) => {
    setBusy(true); setError(undefined);
    try { const value = await work(); onUsage(value.usage); return value; }
    catch (e) { setError(e); return undefined; }
    finally { setBusy(false); }
  };
  return { busy, run, error: error === undefined ? null : <Feedback tone="danger">{aiErrorText(error, ar)}</Feedback> };
}
function CopyButton({ text }: { text: string }) {
  const { t } = useCopy();
  const [done, setDone] = useState(false);
  return <Button variant="quiet" onClick={() => void navigator.clipboard?.writeText(text).then(() => { setDone(true); window.setTimeout(() => setDone(false), 2500); })}>
    <Icon name={done ? 'check' : 'edit'} />{done ? t('copied') : t('copy')}</Button>;
}

// ---------- Questions ----------
type Draft = AiQuestionDraftDto & { key: string; selected: boolean };
function QuestionsTool({ classes, status, onUsage }: ToolProps) {
  const { t, ar, locale, userId } = useCopy();
  const [classId, setClassId] = useState('');
  const lessons = useClassLessons(classId);
  const [lessonIds, setLessonIds] = useState<string[]>([]);
  const [count, setCount] = useState(5);
  const [types, setTypes] = useState<AiQuestionType[]>(['MULTIPLE_CHOICE', 'TRUE_FALSE']);
  const [difficulty, setDifficulty] = useState<AiDifficulty>('medium');
  const [focus, setFocus] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const call = useAiCall(onUsage);
  const chosen = classes.find(c => c.assignment.id === classId);
  useEffect(() => { setLessonIds([]); setDrafts([]); }, [classId]);
  const left = status.limit - status.used;
  const generate = () => void call.run(() => client.aiDraftQuestions({ locale, lessonIds, count, types, difficulty, ...(focus.trim() ? { focus: focus.trim() } : {}) }))
    .then(r => r && setDrafts(r.questions.map((q, i) => ({ ...q, key: Date.now() + ':' + i, selected: true }))));
  const titles = new Map((lessons ?? []).map(l => [l.id, l.title]));
  const update = (key: string, patch: Partial<Draft>) => setDrafts(list => list.map(d => d.key === key ? { ...d, ...patch } : d));
  return <div className="ai-tools">
    <Surface title={t('questions')}><form className="ds-surface-body staff-form-grid" onSubmit={e => { e.preventDefault(); generate(); }}>
      <ClassSelect classes={classes} value={classId} onChange={setClassId} />
      <TextField label={t('count')} type="number" min={1} max={10} required value={count} onChange={e => setCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} />
      <SelectField label={t('difficulty')} value={difficulty} onChange={e => setDifficulty(e.target.value as AiDifficulty)}>
        {(['easy', 'medium', 'hard'] as const).map(d => <option key={d} value={d}>{t(d)}</option>)}
      </SelectField>
      <TextField label={t('focus')} hint={t('focusHint')} maxLength={500} value={focus} onChange={e => setFocus(e.target.value)} />
      <fieldset className="staff-checks"><legend>{t('types')}</legend>
        {AI_QUESTION_TYPES.map(type => <label key={type}><input type="checkbox" checked={types.includes(type)}
          onChange={e => setTypes(e.target.checked ? [...types, type] : types.filter(x => x !== type))} />{t(type)}</label>)}
      </fieldset>
      {classId && (lessons ? <LessonChecks lessons={lessons} selected={lessonIds} onChange={setLessonIds} max={20} legend={t('lessons')} /> : <p className="ai-note">…</p>)}
      <ActionGroup><Button type="submit" variant="primary" disabled={call.busy || !lessonIds.length || !types.length || left <= 0}>
        <Icon name="sparkle" />{call.busy ? t('working') : t('generate')}</Button></ActionGroup>
      {call.error}
    </form></Surface>
    {!!drafts.length && chosen && <Surface title={t('questions')} description={t('reviewNote')}>
      <div className="ds-surface-body ai-tools">
        <ul className="ai-drafts">{drafts.map((d, i) => <li key={d.key} className={'ai-draft' + (d.selected ? ' selected' : '')}>
          <header>
            <label><input type="checkbox" checked={d.selected} onChange={e => update(d.key, { selected: e.target.checked })} />{t('select')} {i + 1}</label>
            <Badge>{t(d.type)}</Badge>
            {d.lessonId && titles.has(d.lessonId) && <small>{t('from')}: {titles.get(d.lessonId)}</small>}
          </header>
          <TextAreaField label={ar ? 'نص السؤال' : 'Question text'} rows={2} maxLength={5000} value={d.text} onChange={e => update(d.key, { text: e.target.value })} />
          {!!d.options.length && <ol>{d.options.map((o, j) => <li key={j} className={o.isCorrect ? 'correct' : ''}>
            {d.type === 'TRUE_FALSE' ? t(o.text.toLowerCase() === 'true' ? 'true' : 'false') : o.text}{o.isCorrect && d.type !== 'SHORT_ANSWER' ? ' ✓' : ''}
            {d.type === 'SHORT_ANSWER' && <small> · {t('accepted')}</small>}</li>)}</ol>}
          <TextField label={t('points')} type="number" min={1} max={100} value={d.points} onChange={e => update(d.key, { points: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} />
          {d.explanation && <small>{t('explanation')}: {d.explanation}</small>}
        </li>)}</ul>
        <SaveToBank chosen={chosen} userId={userId} drafts={drafts.filter(d => d.selected && d.text.trim())} onSaved={() => setDrafts([])} />
      </div>
    </Surface>}
  </div>;
}
function SaveToBank({ chosen, userId, drafts, onSaved }: { chosen: ClassDto; userId: string; drafts: Draft[]; onSaved: () => void }) {
  const { t, ar } = useCopy();
  const [banks, setBanks] = useState<QuestionBankDto[]>();
  const [bankId, setBankId] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState<string>();
  useEffect(() => {
    let active = true;
    client.questionBanks({ subjectId: chosen.subject.id, limit: 100 }).then(p => {
      if (!active) return;
      const own = p.items.filter(b => b.ownerId === userId);
      setBanks(own); setBankId(own[0]?.id ?? 'new');
      setName(`${subjectOf(chosen, ar)} · ${ar ? 'أسئلة مقترحة' : 'Suggested questions'}`);
    }, e => { if (active) setError(e); });
    return () => { active = false; };
  }, [chosen, userId, ar]);
  const save = async () => {
    setBusy(true); setError(undefined);
    try {
      const target = bankId === 'new' ? (await client.createQuestionBank({ subjectId: chosen.subject.id, name: name.trim() })).id : bankId;
      for (const d of drafts) await client.createQuestion(target, { type: d.type, text: d.text.trim(), points: d.points, options: d.options });
      setSaved(target); onSaved();
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  if (saved) return <Feedback tone="success" actions={<Link className="ds-button ds-button-secondary" href={path('questions') + '?bank=' + saved}>{t('openBank')}</Link>}>{t('saved')}</Feedback>;
  if (!banks) return error ? <Feedback tone="danger">{aiErrorText(error, ar)}</Feedback> : null;
  return <div className="staff-form-grid">
    <SelectField label={t('bank')} value={bankId} onChange={e => setBankId(e.target.value)}>
      {banks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
      <option value="new">{t('newBank')}</option>
    </SelectField>
    {bankId === 'new' && <TextField label={t('bankName')} required maxLength={200} value={name} onChange={e => setName(e.target.value)} />}
    <ActionGroup><Button variant="primary" disabled={busy || !drafts.length || (bankId === 'new' && !name.trim())} onClick={() => void save()}>
      <Icon name="check" />{t('save')} ({drafts.length})</Button></ActionGroup>
    {error !== undefined && <Feedback tone="danger">{aiErrorText(error, ar)}</Feedback>}
  </div>;
}

// ---------- Summary ----------
function SummaryTool({ classes, status, onUsage }: ToolProps) {
  const { t, locale } = useCopy();
  const [classId, setClassId] = useState('');
  const lessons = useClassLessons(classId);
  const [lessonId, setLessonId] = useState('');
  const [result, setResult] = useState<AiSummaryDto>();
  const call = useAiCall(onUsage);
  useEffect(() => { setLessonId(''); setResult(undefined); }, [classId]);
  const text = result ? [result.summary, '', t('keyPoints') + ':', ...result.keyPoints.map(p => '• ' + p), '',
    ...result.vocabulary.map(v => `${v.term}: ${v.meaning}`)].join('\n') : '';
  return <div className="ai-tools">
    <Surface title={t('summary')}><form className="ds-surface-body staff-form-grid" onSubmit={e => { e.preventDefault(); void call.run(() => client.aiSummary({ locale, lessonId })).then(r => r && setResult(r)); }}>
      <ClassSelect classes={classes} value={classId} onChange={setClassId} />
      <SelectField label={t('lesson')} value={lessonId} disabled={!lessons?.length} onChange={e => setLessonId(e.target.value)}>
        <option value="">{t('choose')}</option>
        {(lessons ?? []).map(l => <option key={l.id} value={l.id}>{l.title}</option>)}
      </SelectField>
      <ActionGroup><Button type="submit" variant="primary" disabled={call.busy || !lessonId || status.used >= status.limit}>
        <Icon name="sparkle" />{call.busy ? t('working') : t('generate')}</Button></ActionGroup>
      {call.error}
    </form></Surface>
    {result && <Surface title={t('summary')} actions={<CopyButton text={text} />}><div className="ds-surface-body ai-tools">
      <p className="ai-summary">{result.summary}</p>
      {!!result.keyPoints.length && <><h3>{t('keyPoints')}</h3><ul>{result.keyPoints.map((p, i) => <li key={i}>{p}</li>)}</ul></>}
      {!!result.vocabulary.length && <Table label={t('vocabulary')} columns={[t('term'), t('meaning')]} density="compact">
        {result.vocabulary.map((v, i) => <tr key={i}><td><strong>{v.term}</strong></td><td>{v.meaning}</td></tr>)}
      </Table>}
    </div></Surface>}
  </div>;
}

// ---------- Rubric ----------
function RubricTool({ classes, status, onUsage }: ToolProps) {
  const { t, locale } = useCopy();
  const [classId, setClassId] = useState('');
  const lessons = useClassLessons(classId);
  const [lessonIds, setLessonIds] = useState<string[]>([]);
  const [task, setTask] = useState('');
  const [total, setTotal] = useState(10);
  const [result, setResult] = useState<AiRubricDto>();
  const call = useAiCall(onUsage);
  useEffect(() => { setLessonIds([]); }, [classId]);
  const text = result ? result.criteria.map(c => `${c.name} — ${c.description}\n` + c.levels.map(l => `  ${l.label} (${l.points}): ${l.descriptor}`).join('\n')).join('\n\n') : '';
  return <div className="ai-tools">
    <Surface title={t('rubric')}><form className="ds-surface-body staff-form-grid" onSubmit={e => { e.preventDefault();
      void call.run(() => client.aiRubric({ locale, task: task.trim(), totalPoints: total, ...(lessonIds.length ? { lessonIds } : {}) })).then(r => r && setResult(r)); }}>
      <TextAreaField label={t('task')} hint={t('taskHint')} required rows={3} maxLength={4000} value={task} onChange={e => setTask(e.target.value)} />
      <TextField label={t('total')} type="number" min={1} max={1000} required value={total} onChange={e => setTotal(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))} />
      <ClassSelect classes={classes} value={classId} onChange={setClassId} />
      {classId && lessons && <LessonChecks lessons={lessons} selected={lessonIds} onChange={setLessonIds} max={10} legend={t('optionalLessons')} />}
      <ActionGroup><Button type="submit" variant="primary" disabled={call.busy || !task.trim() || status.used >= status.limit}>
        <Icon name="sparkle" />{call.busy ? t('working') : t('generate')}</Button></ActionGroup>
      {call.error}
    </form></Surface>
    {result && <Surface title={`${t('rubric')} · ${result.totalPoints}`} actions={<CopyButton text={text} />}><div className="ds-surface-body">
      <Table label={t('rubric')} className="ai-rubric" columns={[t('criterion'), t('levels')]}>
        {result.criteria.map((c, i) => <tr key={i}>
          <td><strong>{c.name}</strong><br /><small>{c.description}</small></td>
          <td><ul>{c.levels.map((l, j) => <li key={j}><span className="ai-points">{l.points}</span> · <strong>{l.label}</strong>: {l.descriptor}</li>)}</ul></td>
        </tr>)}
      </Table>
    </div></Surface>}
  </div>;
}
