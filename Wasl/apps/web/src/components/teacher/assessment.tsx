
'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatSchoolDate, formatSchoolNumber, type AssessmentAuthorDetailDto, type QuestionAuthorDto, type SubmissionDto } from '@wasl/shared';
import { ActionGroup, ActionLink, Badge, Button, ClampedText, EmptyState, Feedback, Icon, SelectField, Surface, TextAreaField, TextField } from '@/components/design-system';
import { client } from '@/components/connected/session';
import { all } from '@/lib/connected/http';
import { MutationError,RequestState,useSchoolLoad,useSchoolMutation } from '@/components/school/state';
import { assessmentData,classRows,rosterRows } from './data';
import { asClass,destination,display,path,related,toRow,type Refs } from './model';
import { ConfirmAction,DownloadAction,TeacherHeader,TeacherStatus,TeacherValue } from './records';
import { useTeacherCopy } from './shell';

type Assessment = AssessmentAuthorDetailDto;
const lifecycle = {
  publish: (id:string) => client.publishAssessment(id),
  unpublish: (id:string) => client.unpublishAssessment(id),
  closeAssessment: (id:string) => client.closeAssessment(id),
  startGrading: (id:string) => client.startAssessmentGrading(id),
  release: (id:string) => client.releaseAssessmentResults(id),
  archive: (id:string) => client.archiveAssessment(id),
};
const consequences: Record<keyof typeof lifecycle,string> = {
  publish:'assessmentPublishHelp',unpublish:'unpublishHelp',closeAssessment:'closeHelp',
  startGrading:'actionHelp',release:'resultsHelp',archive:'archivedHelp',
};
export function TeacherAssessment({id,back}:{id:string;back:string}) {
  const {t,locale} = useTeacherCopy();
  const [questionsDirty,setQuestionsDirty] = useState(false);
  const load = useSchoolLoad(useCallback(() => assessmentData(id),[id]));
  const data = load.data;
  const item = data?.item;
  const teacherClass = data?.classes.find(row => row.id === item?.sectionSubjectId);
  const writable = teacherClass && !asClass(teacherClass)?.academicYear.archived;
  const title = item?.title ?? t('assessment');
  const state = item?.status;
  const available: (keyof typeof lifecycle)[] = !writable || !item || !data ? []
    : state === 'DRAFT' ? (item.questionCount && !questionsDirty ? ['publish'] : [])
    : state === 'OPEN' || state === 'SCHEDULED' ? ['closeAssessment',...(data.pending + data.graded === 0 ? ['unpublish' as const] : [])]
    : state === 'CLOSED' ? ['startGrading'] : state === 'GRADING' && !data.pending && data.graded ? ['release']
    : state === 'RESULTS_RELEASED' ? ['archive'] : [];
  const refs: Refs = { assignments:data?.classes ?? [] };
  return <>
    <TeacherHeader area="assessments" title={<ClampedText text={title} />} back={back} actions={writable && state === 'DRAFT' ?
      <ActionLink href={destination('assessments',id,back,true)}><Icon name="edit" />{t('edit')}</ActionLink> : undefined} />
    {!item || !data ? <Surface><RequestState error={load.error} retry={load.retry} /></Surface> :
      <div className="teacher-flow">
        <Surface title={t('details')} actions={<ActionGroup>
          {state !== 'DRAFT' && <ActionLink href={path('submissions',undefined,undefined,new URLSearchParams({assessment:id}))}>{t('submissions')}</ActionLink>}
          {available.map(action => <ConfirmAction key={action} event={action} message={consequences[action]} record={title} onSuccess={load.retry} execute={() => lifecycle[action](id)} />)}
        </ActionGroup>}>
          <div className="ds-surface-body teacher-flow">
            <dl className="teacher-fields">
              {['sectionSubjectId','type','status','opensAt','dueAt','questionCount','totalPoints','resultsReleasedAt'].map(field =>
                <div key={field}><dt>{t(({sectionSubjectId:'classContext',totalPoints:'pointsTotal'} as Record<string,string>)[field] ?? field)}</dt>
                  <dd><TeacherValue row={toRow(item)} field={field} refs={refs} /></dd></div>)}
            </dl>
            {item.instructions && <bdi className="teacher-text">{item.instructions}</bdi>}
            {writable && state === 'DRAFT' && (!item.questionCount || questionsDirty) && <p className="teacher-note">{t(questionsDirty ? 'saveQuestionsFirst' : 'missingQuestions')}</p>}
            {writable && state === 'GRADING' && !available.includes('release') && <p className="teacher-note">{t('releaseHelp')}</p>}
            {!writable && <p className="teacher-note">{t('readOnly')}</p>}
          </div>
        </Surface>
        {state === 'DRAFT' && writable && asClass(teacherClass!) ? <QuestionPicker key={id+':'+item.questions.map(q => q.id).join(',')}
          assessment={item} subject={asClass(teacherClass!)!.subject.id} onDirty={setQuestionsDirty} onSave={load.retry} /> :
          <Surface title={t('questionCount')}>{item.questions.length ?
            <ol className="ds-surface-body teacher-list">{item.questions.map(question => <li key={question.id} className="teacher-assessment-item">
              <div><bdi className="teacher-text">{question.text}</bdi><small>{t(question.type)}</small></div>
              <Badge>{formatSchoolNumber(locale,question.points)}</Badge>
            </li>)}</ol> : <EmptyState title={t('noQuestions')} />}</Surface>}
      </div>}
  </>;
}

function QuestionPicker({assessment,subject,onDirty,onSave}:{assessment:Assessment;subject:string;onDirty:(value:boolean) => void;onSave:() => void}) {
  const {t,locale} = useTeacherCopy();
  const [bank,setBank] = useState('');
  const [selected,setSelected] = useState<QuestionAuthorDto[]>(assessment.questions);
  const [search,setSearch] = useState('');
  const mutation = useSchoolMutation();
  const banks = useSchoolLoad(useCallback(() => all<{id:string;name:string}>('question-banks?subjectId='+subject),[subject]));
  const selectedBank = bank || banks.data?.[0]?.id;
  const questions = useSchoolLoad(useCallback(() => selectedBank ? all<QuestionAuthorDto>('question-banks/'+selectedBank+'/questions') : Promise.resolve([]),[selectedBank]));
  const modified = selected.map(question => question.id).join(',') !== assessment.questions.map(question => question.id).join(',');
  useEffect(() => {
    onDirty(modified);
    return () => onDirty(false);
  },[modified,onDirty]);
  useEffect(() => {
    if (!modified) return;
    const handle = (event:BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload',handle);
    return () => window.removeEventListener('beforeunload',handle);
  },[modified]);
  const candidates = questions.data?.filter(question => !selected.some(item => item.id === question.id) &&
    question.text.toLocaleLowerCase(locale).includes(search.toLocaleLowerCase(locale)));
  const move = (index:number, offset:number) => {
    const next=[...selected];
    [next[index],next[index+offset]]=[next[index+offset],next[index]];
    setSelected(next);
  };
  return <Surface title={t('selectQuestions')}>
    <div className="ds-surface-body teacher-flow">
      <MutationError error={mutation.error} />
      {!banks.data ? <RequestState error={banks.error} retry={banks.retry} /> : !banks.data.length ? <EmptyState title={t('noBank')}
        actions={<ActionLink href={path('banks','new',undefined,new URLSearchParams({subjectId:subject,from:path('assessments',assessment.id)}))}>{t('banks')}</ActionLink>} /> :
        <div className="teacher-columns">
          <div className="teacher-flow">
            <SelectField label={t('questionBankId')} value={selectedBank ?? ''} onChange={event => {setBank(event.currentTarget.value);setSearch('');}}>
              {banks.data.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </SelectField>
            <TextField label={t('search')} type="search" dir="auto" value={search} onChange={event => setSearch(event.currentTarget.value)} />
            {!questions.data ? <RequestState error={questions.error} retry={questions.retry} /> :
              candidates?.length ? <ul className="teacher-list">{candidates.map(question => <li key={question.id} className="learning-row teacher-question-row teacher-assessment-item">
                <div><ClampedText text={question.text} /><small>{t(question.type)} · {formatSchoolNumber(locale,question.points)}</small></div>
                <Button disabled={mutation.busy || selected.length >= 200} onClick={() => setSelected(current => [...current,question])}>{t('addQuestion')}</Button>
              </li>)}</ul> : <EmptyState title={t('noQuestions')} />}
          </div>
          <div className="teacher-flow">
            <h3>{t('questionCount')} · {formatSchoolNumber(locale,selected.length)} <span className="teacher-note"> / {t('pointsTotal')} · {formatSchoolNumber(locale, selected.reduce((sum,question) => sum+question.points,0))}</span></h3>
            {!selected.length && <p className="teacher-note">{t('missingQuestions')}</p>}
            <ol className="teacher-list">{selected.map((question,index) => <li key={question.id} className="teacher-assessment-item">
              <div><ClampedText text={question.text} /><small>{formatSchoolNumber(locale,question.points)}</small></div>
              <ActionGroup compact>
                <Button aria-label={t('up')} disabled={mutation.busy||!index} onClick={() => move(index,-1)}>↑</Button>
                <Button aria-label={t('down')} disabled={mutation.busy||index===selected.length-1} onClick={() => move(index,1)}>↓</Button>
                <Button disabled={mutation.busy} onClick={() => setSelected(current => current.filter(item => item.id !== question.id))}>{t('remove')}</Button>
              </ActionGroup>
            </li>)}</ol>
            <ActionGroup><Button variant="primary" disabled={mutation.busy || !modified} onClick={async () => {
              if (await mutation.run(() => client.replaceAssessmentQuestions(assessment.id,{questions:selected.map((question,order) => ({questionId:question.id,order}))}))) onSave();
            }}>{t(mutation.busy ? 'saving' : 'saveQuestions')}</Button></ActionGroup>
          </div>
        </div>}
    </div>
  </Surface>;
}

async function submissionData(id:string) {
  const submission = await client.submission(id);
  const assessment = await client.assessment(submission.assessmentId) as Assessment;
  const [roster,classes] = await Promise.all([rosterRows(assessment.sectionSubjectId),classRows()]);
  return {submission,assessment,student:roster.find(row => row.id === submission.studentId),classes};
}
export function TeacherSubmission({id,back}:{id:string;back:string}) {
  const {t,locale} = useTeacherCopy();
  const load = useSchoolLoad(useCallback(() => submissionData(id),[id]));
  const data = load.data;
  return <>
    <TeacherHeader area="submissions" title={data ? <ClampedText text={data.student ? display(data.student,locale) : data.assessment.title} /> : t('submissions')} back={back}
      actions={data && <ActionLink href={destination('assessments',data.assessment.id,destination('submissions',id,back))}>{t('openAssessment')}</ActionLink>} />
    {!data ? <Surface><RequestState error={load.error} retry={load.retry} /></Surface> :
      <div className="teacher-flow">
        <Surface title={t('details')}><div className="ds-surface-body teacher-flow">
          <dl className="teacher-fields">
            <div><dt>{t('assessment')}</dt><dd><bdi>{data.assessment.title}</bdi></dd></div>
            <div><dt>{t('classContext')}</dt><dd><TeacherValue field="sectionSubjectId" row={toRow(data.assessment)} refs={{assignments:data.classes}} /></dd></div>
            <div><dt>{t('status')}</dt><dd><TeacherStatus value={data.submission.status} /></dd></div>
            <div><dt>{t('submittedAt')}</dt><dd>{data.submission.submittedAt ? formatSchoolDate(locale,data.submission.submittedAt,true) : '—'}</dd></div>
            <div><dt>{t('score')}</dt><dd>{data.submission.score === null ? '—' : formatSchoolNumber(locale,data.submission.score)} / {formatSchoolNumber(locale,data.assessment.totalPoints)}</dd></div>
          </dl>
        </div></Surface>
        <GradingForm submission={data.submission} assessment={data.assessment} writable={!asClass(related({assignments:data.classes},'assignments',data.assessment.sectionSubjectId) ?? toRow({}))?.academicYear.archived} onSave={load.retry} />
      </div>}
  </>;
}
function GradingForm({submission,assessment,writable,onSave}:{submission:SubmissionDto;assessment:Assessment;writable:boolean;onSave:() => void}) {
  const {t,locale} = useTeacherCopy();
  const mutation = useSchoolMutation();
  const [scores,setScores] = useState<Record<string,string>>(() => Object.fromEntries(submission.answers.map(answer => [answer.questionId,String(answer.score ?? '')])));
  const [feedback,setFeedback] = useState(submission.feedback ?? '');
  const [errors,setErrors] = useState<Record<string,string>>({});
  const canGrade = writable && (assessment.status === 'GRADING' || assessment.status === 'CLOSED');
  const answers = new Map(submission.answers.map(answer => [answer.questionId,answer]));
  const number = (value:number) => formatSchoolNumber(locale,value);
  return <Surface title={t('gradebook')}>
    <div className="ds-surface-body teacher-flow">
      <MutationError error={mutation.error} />
      {!canGrade && ['OPEN','SCHEDULED'].includes(assessment.status) && <Feedback>{t('closeFirst')}</Feedback>}
      <form className="teacher-form" noValidate aria-busy={mutation.busy} onSubmit={async event => {
        event.preventDefault();
        if (!canGrade) return;
        const current = event.currentTarget;
        const issues:Record<string,string>={};
        const marks = assessment.questions.map(question => {
          const value = scores[question.id];
          const score = Number(value);
          if (!value || !Number.isFinite(score) || score < 0 || score > question.points) issues[question.id] = t('marksInvalid');
          return {questionId:question.id,score};
        });
        if (feedback.length > 20000) issues.feedback=t('feedbackTooLong');
        setErrors(issues);
        if (Object.keys(issues).length) {
          const first = Object.keys(issues)[0];
          (current.elements.namedItem(first === 'feedback' ? 'feedback' : 'score-'+first) as HTMLElement | null)?.focus();
          return;
        }
        const result = await mutation.run(() => client.gradeSubmission(submission.id,{answers:marks,feedback:feedback.trim() || null}));
        if (result) onSave();
      }}>
        <fieldset disabled={mutation.busy}>
          {assessment.questions.map(question => {
            const answer = answers.get(question.id);
            const option = question.options.find(item => item.id === answer?.response);
            const text = option ? (question.type === 'TRUE_FALSE' ? t(option.text.toLowerCase()) : option.text) : answer?.response;
            return <article className="teacher-assessment-item teacher-flow" key={question.id}>
              <h3><bdi>{question.text}</bdi></h3>
              <div><small>{t('answer')}</small><bdi className="teacher-text">{question.type === 'FILE_UPLOAD' && answer?.fileKey ? t('attachedFile') : text || t('emptyAnswer')}</bdi></div>
              {answer?.fileKey && <ActionGroup><DownloadAction storageKey={answer.fileKey} answer /></ActionGroup>}
              {canGrade ? <TextField type="number" step="any" min={0} max={question.points} name={'score-'+question.id}
                label={t('questionScore')+' · '+number(question.points)} value={scores[question.id] ?? ''} error={errors[question.id]} onChange={event => {
                  const value=event.currentTarget.value;setScores(current => ({...current,[question.id]:value}));
                }} required /> : answer?.score != null && <p>{t('score')} · {number(answer.score)} / {number(question.points)}</p>}
            </article>;
          })}
          {canGrade ? <TextAreaField name="feedback" label={t('feedbackStudent')} dir="auto" rows={4} maxLength={20000}
            value={feedback} error={errors.feedback} onChange={event => setFeedback(event.currentTarget.value)} /> :
            feedback && <div><small>{t('feedbackStudent')}</small><bdi className="teacher-text">{feedback}</bdi></div>}
        </fieldset>
        {canGrade && <ActionGroup><Button variant="primary" type="submit" disabled={mutation.busy}>{t('gradeSave')}</Button></ActionGroup>}
      </form>
    </div>
  </Surface>;
}
