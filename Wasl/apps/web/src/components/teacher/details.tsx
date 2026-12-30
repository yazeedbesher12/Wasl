
'use client';

import { LessonExperiment } from '../support/experiment';
import { ReadingCoach } from '../support/reading-coach';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { formatSchoolNumber, type ClassDto } from '@wasl/shared';
import { ActionGroup,ActionLink,Button,ClampedText,EmptyState,Icon,Pagination,Surface,Table,TextField } from '@/components/design-system';
import { all,api } from '@/lib/connected/http';
import type { Row } from '@/lib/connected/catalog';
import { client,useApiSession } from '@/components/connected/session';
import { RequestState,useSchoolLoad } from '@/components/school/state';
import { countSummary } from '@/components/school/model';
import { classRows,fetchDetails,listNumber } from './data';
import { canEdit } from './editor';
import { asClass,classContext,classLabel,definition,destination,display,editorTitle,pageSize,path,related,subjectName,type Area,type Refs } from './model';
import { ConfirmAction,createPath,DownloadAction,TeacherHeader,TeacherStatus,TeacherValue } from './records';
import { useTeacherCopy } from './shell';
import { InteractiveVideo } from '../support/interactive-video';

function classFor(area:Area,row:Row,refs:Refs):ClassDto | undefined {
  const lesson = area === 'resources' ? related(refs,'lessons',row.lessonId) : area === 'lessons' ? row : undefined;
  const unit = lesson ? related(refs,'units',lesson.unitId) : undefined;
  const assignment = related(refs,'assignments',row.sectionSubjectId ?? unit?.sectionSubjectId);
  return assignment && asClass(assignment);
}

export function ContentDetails({area,id,back}:{area:Area;id:string;back:string}) {
  const {t,locale} = useTeacherCopy();
  const {user} = useApiSession();
  const load = useSchoolLoad(useCallback(() => fetchDetails(area,id),[area,id]));
  const data = load.data;
  const record = data?.row;
  const title = record ? display(record,locale) : t(area);
  const classInfo = data && classFor(area,data.row,data.refs);
  const archived = !!classInfo?.academicYear.archived;
  const owner = record?.authorId === user?.id;
  const editable = data && canEdit(area,data.row,data.refs,user!.id);
  const allowLessonStatus = area === 'lessons' && !archived && record && ['DRAFT','PUBLISHED'].includes(String(record.status));
  const allowAnnouncementStatus = area === 'announcements' && !archived && record && owner && ['DRAFT','PUBLISHED'].includes(String(record.status));
  return <>
    <TeacherHeader area={area} title={<ClampedText text={title} />} back={back}
      actions={editable ? <ActionLink href={destination(area,id,back,true)} variant="primary"><Icon name="edit" />{t('edit')}</ActionLink> : undefined} />
    {!data || !record ? <Surface><RequestState error={load.error} retry={load.retry} /></Surface> :
      <div className="teacher-flow">
        <Surface title={t('details')} actions={(allowLessonStatus || allowAnnouncementStatus) &&
          <ConfirmAction event={record.status === 'DRAFT' ? 'publish' : 'archive'}
            message={area === 'lessons' ? record.status === 'DRAFT' ? 'lessonPublishHelp' : 'lessonArchiveHelp' : record.status === 'DRAFT' ? 'publishHelp' : 'archiveAnnouncement'}
            record={title} onSuccess={load.retry}
            execute={() => area === 'lessons' ? api('lessons/'+id,'PATCH',{status:record.status === 'DRAFT' ? 'PUBLISHED' : 'ARCHIVED'}) :
              record.status === 'DRAFT' ? client.publishAnnouncement(id) : client.archiveAnnouncement(id)} />}>
          <div className="ds-surface-body teacher-flow">
            <dl className="teacher-fields">{[...definition(area).columns.filter(field => !['title','text','name'].includes(field)),
              ...area === 'announcements' ? ['sectionSubjectId'] : area === 'questions' ? ['questionBankId'] : area === 'resources' ? ['offlineAllowed'] : []].map(field =>
              <div key={field}><dt>{t(field === 'sectionSubjectId' ? 'classContext' : field)}</dt><dd><TeacherValue row={record} field={field} refs={data.refs} /></dd></div>)}
              {classInfo && !record.sectionSubjectId && <div><dt>{t('classContext')}</dt>
                <dd><Link className="teacher-inline" href={path('classes',classInfo.assignment.id)}><bdi>{classLabel(classInfo,locale)}</bdi></Link></dd></div>}
              {area === 'banks' && <div><dt>{t('ownership')}</dt><dd>{t(record.ownerId === user?.id ? 'own' : 'shared')}</dd></div>}
            </dl>
            {archived && <p className="teacher-note">{t('archivedYear')}</p>}
            {!!record.body && <bdi className="teacher-text">{String(record.body)}</bdi>}
            {area === 'questions' && <><bdi className="teacher-text">{String(record.text)}</bdi>
              {Array.isArray(record.options) && !!record.options.length && <ul className="teacher-list">{record.options.map(item => <li key={item.id}>
                <bdi>{record.type === 'TRUE_FALSE' ? t(String(item.text).toLowerCase()) : item.text}</bdi>{item.isCorrect && <span>{t('correct')}</span>}
              </li>)}</ul>}
            </>}
            {area === 'resources' && <ActionGroup>
              {typeof record.storageKey === 'string' && record.type === 'FILE' && <DownloadAction storageKey={record.storageKey} />}
              {typeof record.url === 'string' && /^https:\/\//i.test(record.url) && <a className="ds-button ds-button-secondary" href={record.url} rel="noreferrer" target="_blank">{t('openUrl')}</a>}
            </ActionGroup>}
          </div>
        </Surface>
        {area === 'lessons' && <Surface><div className="ds-surface-body adaptive-box">
          <LessonExperiment key={'experiment:' + id} lessonId={id} ar={locale === 'ar'} teacher readOnly={archived} />
          <ReadingCoach key={'reading:' + id} lessonId={id} ar={locale === 'ar'} teacher readOnly={archived} />
          <InteractiveVideo key={id} lessonId={id} ar={locale === 'ar'} teacher readOnly={archived} />
        </div></Surface>}
        <ContentRelations area={area} row={record} origin={destination(area,id,back)} archived={archived} ownerId={user!.id} />
      </div>}
  </>;
}
function ContentRelations({area,row,origin,archived,ownerId}:{area:Area;row:Row;origin:string;archived:boolean;ownerId:string}) {
  const {t,locale} = useTeacherCopy();
  const kind = area === 'units' ? 'lessons' : area === 'lessons' ? 'resources' : area === 'banks' ? 'questions' : undefined;
  const field = area === 'units' ? 'unitId' : area === 'lessons' ? 'lessonId' : 'bank';
  const context = new URLSearchParams({[field]:row.id});
  const load = useSchoolLoad(useCallback(() => !kind ? Promise.resolve([] as Row[]) :
    all<Row>(kind === 'questions' ? 'question-banks/'+row.id+'/questions' : kind+'?'+new URLSearchParams({[field]:row.id})),[kind,field,row.id]));
  if (!kind) return null;
  const create = !archived && (area !== 'banks' || row.ownerId === ownerId) && (area !== 'lessons' || row.status === 'DRAFT');
  return <Surface title={t(kind)} actions={<ActionGroup>
    <ActionLink href={path(kind,undefined,undefined,context)} variant="quiet">{t('view')}</ActionLink>
    {create && <ActionLink href={createPath(kind,origin,context)}><Icon name="plus" />{editorTitle(kind,locale)}</ActionLink>}
  </ActionGroup>}>
    {!load.data ? <RequestState error={load.error} retry={load.retry} /> : load.data.length ?
      <ul className="ds-surface-body teacher-list">{load.data.slice(0,8).map(item => <li key={item.id}>
        <Link className="teacher-inline" href={destination(kind,item.id,origin)}><ClampedText text={display(item,locale)} /></Link>
        {typeof item.status === 'string' && <TeacherStatus value={item.status} />}
      </li>)}</ul> : <EmptyState title={t('empty')} />}
  </Surface>;
}

async function readClass(id:string) {
  const row = (await classRows()).find(item => item.id === id);
  if (!row) throw Object.assign(new Error('Class unavailable'),{status:404});
  const [units,assessments] = await Promise.all([
    all<Row>('units?sectionSubjectId='+id),all<Row>('assessments?sectionSubjectId='+id),
  ]);
  return {classInfo:asClass(row)!,units,assessments};
}
export function TeacherClass({id,back,query}:{id:string;back:string;query:string}) {
  const {t,locale} = useTeacherCopy();
  const load = useSchoolLoad(useCallback(() => readClass(id),[id]));
  const detail = load.data;
  const info = detail?.classInfo;
  const origin = destination('classes',id,back);
  const params = new URLSearchParams({sectionSubjectId:id});
  return <>
    <TeacherHeader area="classes" title={info ? <ClampedText text={subjectName(info.subject,locale)} /> : t('classes')} back={back} description={info && classContext(info)} />
    {!detail || !info ? <Surface><RequestState error={load.error} retry={load.retry} /></Surface> :
      <div className="teacher-flow">
        <Surface title={t('classContext')} actions={!info.academicYear.archived && <ActionGroup>
          {(['units','assessments','announcements'] as const).map(area => <ActionLink key={area} href={createPath(area,origin,params)}><Icon name="plus" />{editorTitle(area,locale)}</ActionLink>)}
        </ActionGroup>}>
          <div className="ds-surface-body">
            <dl className="teacher-fields">
              <div><dt>{t('year')}</dt><dd><bdi>{info.academicYear.name}</bdi></dd></div>
              <div><dt>{t('gradeId')}</dt><dd><bdi>{info.grade.name}</bdi></dd></div>
              <div><dt>{t('sectionId')}</dt><dd><bdi>{info.section.name}</bdi></dd></div>
              <div><dt>{t('subjectId')}</dt><dd><bdi>{subjectName(info.subject,locale)}</bdi></dd></div>
            </dl>
            {info.academicYear.archived && <p className="teacher-note">{t('archivedYear')}</p>}
          </div>
        </Surface>
        <div className="teacher-columns">{(['units','assessments'] as const).map(area => <Surface key={area} title={t(area)}
          actions={<ActionLink href={path(area,undefined,undefined,params)} variant="quiet">{t('view')}</ActionLink>}>
          {detail[area].length ? <ul className="ds-surface-body teacher-list">
            {detail[area].slice(0,8).map(row => <li key={row.id}>
              <Link className="teacher-inline" href={destination(area,row.id,origin)}><ClampedText text={display(row,locale)} /></Link>
              {typeof row.status === 'string' && <TeacherStatus value={row.status} />}
            </li>)}
          </ul> : <EmptyState title={t('empty')} />}
        </Surface>)}</div>
        <ClassRoster id={id} back={back} query={query} />
      </div>}
  </>;
}
function ClassRoster({id,back,query}:{id:string;back:string;query:string}) {
  const {t,locale} = useTeacherCopy();
  const router = useRouter();
  const params = new URLSearchParams(query);
  const page = listNumber(params);
  const search = params.get('rosterSearch')?.trim().slice(0,200) ?? '';
  const roster = useSchoolLoad(useCallback(() => client.teacherRoster(id,{page,limit:pageSize,search}),[id,page,search]));
  const move = (page:number, value = search) => {
    const query = new URLSearchParams({from:back});
    if (page > 1) query.set('page',String(page));
    if (value) query.set('rosterSearch',value);
    return path('classes',id,undefined,query)+'#roster';
  };
  const data = roster.data;
  return <Surface title={t('roster')} id="roster" actions={data && <span>{formatSchoolNumber(locale,data.total)}</span>}>
    <form className="teacher-filter ds-surface-body" onSubmit={event => {
      event.preventDefault();
      router.push(move(1,String(new FormData(event.currentTarget).get('rosterSearch') ?? '').trim()));
    }}>
      <TextField key={search} type="search" name="rosterSearch" label={t('studentSearch')} defaultValue={search} maxLength={200} dir="auto" />
      <Button type="submit">{t('search')}</Button>
    </form>
    {!data ? <RequestState error={roster.error} retry={roster.retry} /> : <>
      {data.items.length ? <Table label={t('roster')} columns={[t('studentId'),t('status')]} className="teacher-directory" density="compact">
        {data.items.map(entry => <tr key={entry.enrollment.id} role="row"><th scope="row" role="rowheader"><ClampedText text={entry.student.fullName} /></th>
          <td role="cell" data-label={t('status')}><TeacherStatus value={entry.enrollment.status} /></td>
        </tr>)}
      </Table> : <EmptyState title={t('empty')} />}
      <Pagination label={t('pagination')} summary={countSummary(locale,data.total,data.items.length ? (page-1)*pageSize+1 : 0,Math.min(page*pageSize,data.total))}
        previous={{label:t('previous'),href:page>1 ? move(page-1) : undefined}} next={{label:t('next'),href:page*pageSize<data.total ? move(page+1):undefined}} />
    </>}
  </Surface>;
}
