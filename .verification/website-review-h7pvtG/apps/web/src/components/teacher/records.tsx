
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { formatSchoolDate, formatSchoolNumber } from '@wasl/shared';
import { ActionGroup, ActionLink, Badge, Breadcrumbs, Button, ClampedText, Dialog, EmptyState, Icon, Metric, PageHeader, Pagination, SelectField, Surface, Table, TextField } from '@/components/design-system';
import { RoleBanner } from '@/components/design-system/banner';
import type { Row } from '@/lib/connected/catalog';
import { useApiSession, client } from '@/components/connected/session';
import { MutationError, RequestState, useSchoolLoad, useSchoolMutation } from '@/components/school/state';
import { countSummary } from '@/components/school/model';
import { asClass, classContext, classLabel, columnFields, definition, destination, display, editorTitle, filters, pageSize, path, referenceLabel, related, relationFields, subjectName, uuid, type Area, type Refs } from './model';
import { download, listPath, notification, overview, readList, refKeys, refsFor, urlFilters } from './data';
import { useTeacherCopy } from './shell';

export function TeacherHeader({ area,title,description,back,actions }: { area:Area; title?:ReactNode; description?:string; back?:string; actions?:ReactNode }) {
  const { t } = useTeacherCopy();
  return <>
    {area !== 'dashboard' && <Breadcrumbs label={t('breadcrumbs')} items={[
      { title:t('overview'),href:path('dashboard') },
      ...(title && typeof title !== 'string' || title && title !== t(area) ? [{title:t(area),href:back ?? path(area)}] : []),
      { title:title ?? t(area) },
    ]} />}
    <PageHeader title={title ?? t(area)} description={description} actions={back || actions ? <>
      {back && <ActionLink href={back}><Icon name="back" />{t('back')}</ActionLink>}{actions}
    </> : undefined} />
  </>;
}
export function TeacherStatus({ value }: { value:string }) {
  const { t } = useTeacherCopy();
  const tone = ['PUBLISHED','GRADED','RESULTS_RELEASED','read','OPEN'].includes(value) ? 'success'
    : ['GRADING','SUBMITTED','unread','SCHEDULED','LATE'].includes(value) ? 'warning' : 'neutral';
  return <Badge tone={tone}>{t(value)}</Badge>;
}
export function ConfirmAction({ event, message, record, onSuccess, execute }: {
  event:string; message:string; record:string; onSuccess:() => void; execute:() => Promise<unknown>;
}) {
  const { t } = useTeacherCopy();
  const mutation = useSchoolMutation();
  const [open,setOpen] = useState(false);
  return <>
    <Button onClick={() => { mutation.clear(); setOpen(true); }}>{t(event)}</Button>
    {open && <Dialog title={t(event)} closeLabel={t('dismissDialog')} onClose={() => setOpen(false)} busy={mutation.busy}>
      <MutationError error={mutation.error} />
      <p><strong><bdi>{record}</bdi></strong></p>
      <p>{t(message)}</p>
      <ActionGroup>
        <Button disabled={mutation.busy} onClick={() => setOpen(false)}>{t('cancel')}</Button>
        <Button variant="primary" disabled={mutation.busy} onClick={async () => {
          if (await mutation.run(async () => { await execute(); return true; })) { setOpen(false); onSuccess(); }
        }}>{t(mutation.busy ? 'saving' : event)}</Button>
      </ActionGroup>
    </Dialog>}
  </>;
}
export function ReadAction({ id,onSuccess }: { id?:string; onSuccess:() => void }) {
  const { t } = useTeacherCopy();
  const mutation = useSchoolMutation();
  return <>
    <Button variant={id ? 'quiet' : 'secondary'} disabled={mutation.busy} onClick={async () => {
      if (await mutation.run(async () => {
        if (id) await client.readNotification(id); else await client.readAllNotifications();
        return true;
      })) onSuccess();
    }}>{t(id ? 'markRead' : 'markAll')}</Button>
    <MutationError error={mutation.error} />
  </>;
}
export function DownloadAction({ storageKey, answer = false }: { storageKey:string; answer?:boolean }) {
  const { t } = useTeacherCopy();
  const mutation = useSchoolMutation();
  return <><Button disabled={mutation.busy} onClick={() => void mutation.run(() => download(storageKey))}>{t(answer ? 'downloadAnswer' : 'download')}</Button><MutationError error={mutation.error} /></>;
}
export function TeacherValue({ row,field,refs,compact = false }: { row:Row; field:string; refs:Refs; compact?:boolean }) {
  const { t,locale } = useTeacherCopy();
  const value = row[field];
  const label = (text:string) => compact ? <ClampedText text={text} /> : <bdi>{text}</bdi>;
  if (field === 'title' && asClass(row)) return label(subjectName(asClass(row)!.subject,locale));
  if (field === 'title' || field === 'text' || field === 'name') return label(display(row,locale));
  if (field === 'academicContext' && asClass(row)) return label(classContext(asClass(row)!));
  if (field === 'readState') return <TeacherStatus value={row.readAt ? 'read' : 'unread'} />;
  if (field === 'status') return typeof value === 'string' ? <TeacherStatus value={value} /> : '—';
  if (field === 'sectionSubjectId' && !value) return t('wholeSchool');
  if (field === 'type') return typeof value === 'string' ? t(value) : '—';
  if (typeof value === 'boolean') return t(value ? 'yes' : 'no');
  if (typeof value === 'number') return formatSchoolNumber(locale,value);
  if (typeof value !== 'string' || !value) return '—';
  if (field.endsWith('At')) return <time dateTime={value}>{formatSchoolDate(locale,value,true)}</time>;
  const source = relationFields[field];
  if (source) {
    const ref = related(refs,source,value);
    if (!ref) return t('noContext');
    const text = display(ref,locale);
    const areas: Record<string,Area> = { assignments:'classes',units:'units',lessons:'lessons',banks:'banks',assessments:'assessments' };
    return !compact && areas[source] ? <Link className="teacher-inline" href={path(areas[source],ref.id)}>{label(text)}</Link> : label(text);
  }
  return label(value);
}

const headerKeys: Record<string,string> = { sectionSubjectId:'classContext', studentId:'studentId', totalPoints:'pointsTotal', createdAt:'received' };
const contextKeys = ['sectionSubjectId','unitId','lessonId','subjectId','bank','questionBankId'];
export function createPath(area: Area, back:string, query?:URLSearchParams) {
  const params = new URLSearchParams({from:back});
  for (const field of contextKeys) {
    const value = query?.get(field);
    if (value && uuid.test(value)) params.set(field,value);
  }
  return path(area,'new',undefined,params);
}

function FilterSelect({ name,label,initial,children }: { name:string; label:string; initial:string; children:ReactNode }) {
  const [value,setValue] = useState(initial);
  return <SelectField name={name} label={label} value={value} onChange={e => setValue(e.target.value)}>{children}</SelectField>;
}
export function TeacherDirectory({ area,query }: { area:Area; query:string }) {
  const { locale } = useTeacherCopy();
  const { user } = useApiSession();
  const refs = useSchoolLoad(useCallback(() => refsFor(refKeys(area)),[area]));
  if (!refs.data) return <><TeacherHeader area={area} /><Surface><RequestState error={refs.error} retry={refs.retry} /></Surface></>;
  return <LoadedDirectory key={area} area={area} query={query} refs={refs.data} ownerId={user!.id} locale={locale} />;
}
function LoadedDirectory({ area,query,refs,ownerId,locale }: { area:Area; query:string; refs:Refs; ownerId:string; locale:ReturnType<typeof useTeacherCopy>['locale'] }) {
  const { t } = useTeacherCopy();
  const router = useRouter();
  const load = useSchoolLoad(useCallback(() => readList(area,new URLSearchParams(query),refs,ownerId,locale),[area,query,refs,ownerId,locale]));
  const unread = useSchoolLoad(useCallback(() => area === 'notifications' ? client.unreadNotificationCount() : Promise.resolve(undefined),[area]));
  const queryParams = new URLSearchParams(query);
  const selected = urlFilters(area,queryParams);
  const search = useRef<HTMLInputElement>(null);
  const committed = selected.get('search') ?? '';
  useEffect(() => { if (search.current) search.current.value = committed; },[committed]);
  const activeAssessment = (refs.assessments ?? []).filter(row => row.status !== 'DRAFT');
  if (area === 'gradebook' || area === 'submissions') {
    if (!selected.has('assessment')) {
      const item = activeAssessment.find(row => row.status === 'GRADING' || row.status === 'CLOSED') ?? activeAssessment[0];
      if (item) selected.set('assessment',item.id);
    }
  }
  if (area === 'questions' && !selected.has('bank') && refs.banks?.[0]) selected.set('bank',refs.banks[0].id);
  const directory = listPath(area,selected,load.data?.page ?? Number(queryParams.get('page') || 1));
  const col = columnFields(area);
  const canCreate = definition(area)?.create?.includes('TEACHER');
  const bank = related(refs,'banks',selected.get('bank'));
  const allowCreation = area !== 'questions' || !bank || bank.ownerId === ownerId;
  const inboxReload = () => { load.retry(); unread.retry(); };
  return <>
    <TeacherHeader area={area} description={area === 'notifications' && unread.data
      ? t('unreadCount') + ' · ' + formatSchoolNumber(locale,unread.data.count) : undefined} actions={<>
      {canCreate && allowCreation && <ActionLink href={createPath(area,directory,selected)} variant="primary"><Icon name="plus" />{editorTitle(area,locale)}</ActionLink>}
      {!!unread.data?.count && <ReadAction onSuccess={inboxReload} />}
    </>} />
    <Surface>
      <form className="teacher-filter ds-surface-body" onSubmit={event => {
        event.preventDefault();
        const params = new URLSearchParams();
        for (const [key,value] of new FormData(event.currentTarget)) params.set(key,String(value));
        router.push(listPath(area,params),{scroll:false});
      }}>
        <TextField name="search" ref={search} type="search" defaultValue={committed} maxLength={200} label={t('search')} dir="auto" placeholder={t('searchHint')} />
        {filters(area).map(filter => {
          const options = filter.source === 'assessments' ? activeAssessment : filter.source ? refs[filter.source] ?? [] : [];
          return <FilterSelect key={filter.key+':'+selected.get(filter.key)} name={filter.key} label={t(filter.label ?? filter.key)} initial={selected.get(filter.key) ?? ''}>
            <option value="">{t(['bank','assessment'].includes(filter.key) ? 'choose' : 'all')}</option>
            {filter.values?.map(value => <option key={value} value={value}>{t(value)}</option>)}
            {options.map(item => <option key={item.id} value={item.id}>{referenceLabel(filter.source ?? '',item,refs,locale)}</option>)}
          </FilterSelect>;
        })}
        <ActionGroup><Button type="submit">{t('apply')}</Button>{query && <ActionLink href={path(area)} variant="quiet">{t('clear')}</ActionLink>}</ActionGroup>
      </form>
      {!load.data ? <RequestState error={load.error} retry={load.retry} /> :
        load.data.items.length ? <Table label={t(area)} density="compact" className="teacher-directory" columns={[...col.map(key => t(headerKeys[key] ?? key)),t('actions')]}>
          {load.data.items.map(row => {
            const back = area === 'gradebook' ? destination('submissions',row.id,directory) : destination(area,row.id,directory);
            return <tr key={row.id} role="row">{col.map((field,index) => {
              const value = <TeacherValue row={row} field={field} refs={load.data!.refs} compact />;
              return index === 0 ? <th key={field} role="rowheader" scope="row"><Link href={back}>{value}</Link></th> :
                <td key={field} role="cell" data-label={t(headerKeys[field] ?? field)}>{value}</td>;
            })}
              <td role="cell"><ActionGroup compact><ActionLink href={back} variant="quiet">{t('view')}</ActionLink>
                {area === 'notifications' && !row.readAt && <ReadAction id={row.id} onSuccess={inboxReload} />}</ActionGroup></td>
            </tr>;
          })}
        </Table> : <EmptyState title={t(area === 'notifications' ? 'notificationsEmpty' : (area === 'submissions' || area === 'gradebook') && !selected.get('assessment') ? 'filterAssessment' : query ? 'noMatches' : 'empty')} />}
      {load.data && <Pagination label={t('pagination')} summary={countSummary(locale,load.data.total,load.data.items.length ? (load.data.page-1)*pageSize+1 : 0,Math.min(load.data.total,load.data.page*pageSize))}
        previous={{label:t('previous'),href:load.data.page > 1 ? listPath(area,selected,load.data.page-1) : undefined}}
        next={{label:t('next'),href:load.data.page * pageSize < load.data.total ? listPath(area,selected,load.data.page+1) : undefined}} />}
    </Surface>
  </>;
}

export function TeacherOverview() {
  const { t,locale } = useTeacherCopy();
  const load = useSchoolLoad(overview);
  const data = load.data;
  const number = (value:number) => formatSchoolNumber(locale,value);
  return <>
    <RoleBanner tone="teacher" title={t('overview')} description={t('intro')} />
    {!data ? <Surface><RequestState error={load.error} retry={load.retry} /></Surface> : <div className="teacher-flow">
      <div className="teacher-metrics">
        <Metric icon="school" label={t('classes')} value={number(data.classes.length)} />
        <Metric icon="cap" label={t('totalAssessments')} value={number(data.assessments)} />
        <Metric icon="check" label={t('pending')} value={number(data.pendingCount)} />
        <Metric icon="alert" label={t('unreadCount')} value={number(data.unread)} />
      </div>
      <Surface title={t('quick')}><div className="ds-surface-body"><ActionGroup>
        {(['lessons','assessments','announcements'] as const).map(area => <ActionLink key={area} href={createPath(area,path(area))}><Icon name="plus" />{editorTitle(area,locale)}</ActionLink>)}
      </ActionGroup></div></Surface>
      <div className="teacher-columns">
        <Surface title={t('classes')} actions={<ActionLink href={path('classes')} variant="quiet">{t('view')}</ActionLink>}>
          {data.classes.length ? <ul className="ds-surface-body teacher-list">{data.classes.slice(0,6).map(row => <li key={row.id}>
            <Link className="teacher-inline" href={path('classes',row.id)}><ClampedText text={classLabel(asClass(row)!,locale)} /></Link>
          </li>)}</ul> : <EmptyState title={t('empty')} />}
        </Surface>
        <Surface title={t('pendingAssessments')} actions={<ActionLink href={path('gradebook')} variant="quiet">{t('view')}</ActionLink>}>
          {data.pending.length ? <ul className="ds-surface-body teacher-list">{data.pending.slice(0,6).map(item => <li key={item.assessment.id}>
            <Link className="teacher-inline" href={path('gradebook',undefined,undefined,new URLSearchParams({assessment:item.assessment.id}))}><ClampedText text={display(item.assessment,locale)} /></Link>
            <Badge tone="warning">{number(item.count)}</Badge>
          </li>)}</ul> : <EmptyState title={t('noGrades')} />}
        </Surface>
        <Surface title={t('upcoming')} actions={<ActionLink href={path('assessments')} variant="quiet">{t('view')}</ActionLink>}>
          {data.upcoming.length ? <ul className="ds-surface-body teacher-list">{data.upcoming.map(item => <li key={item.id}>
            <Link className="teacher-inline" href={path('assessments',item.id)}><ClampedText text={display(item,locale)} /></Link>
            <TeacherValue row={item} field="dueAt" refs={{}} />
          </li>)}</ul> : <EmptyState title={t('empty')} />}
        </Surface>
        <Surface title={t('recent')} actions={<ActionLink href={path('announcements')} variant="quiet">{t('view')}</ActionLink>}>
          {data.announcements.length ? <ul className="ds-surface-body teacher-list">{data.announcements.map(item => <li key={item.id}>
            <Link className="teacher-inline" href={path('announcements',item.id)}><ClampedText text={display(item,locale)} /></Link>
            <TeacherValue row={item} field="publishedAt" refs={{}} />
          </li>)}</ul> : <EmptyState title={t('empty')} />}
        </Surface>
      </div>
    </div>}
  </>;
}

export function TeacherNotification({ id,back }: { id:string; back:string }) {
  const { t,locale } = useTeacherCopy();
  const load = useSchoolLoad(useCallback(() => notification(id),[id]));
  const row = load.data?.row;
  const target = row?.type === 'ANNOUNCEMENT_PUBLISHED' ? 'announcements' : row?.type === 'SUBMISSION_RECEIVED' ? 'submissions' : undefined;
  return <>
    <TeacherHeader area="notifications" title={row ? display(row as unknown as Row,locale) : t('notification')} back={back} />
    <Surface title={t('notification')}>
      {!load.data ? <RequestState error={load.error} retry={load.retry} /> : !row ? <EmptyState title={t('recordUnavailable')} /> :
        <div className="ds-surface-body teacher-flow">
          <dl className="teacher-fields">
            <div><dt>{t('received')}</dt><dd><time dateTime={row.createdAt}>{formatSchoolDate(locale,row.createdAt,true)}</time></dd></div>
            <div><dt>{t('readState')}</dt><dd><TeacherStatus value={row.readAt ? 'read' : 'unread'} /></dd></div>
          </dl>
          <ActionGroup>{target && <ActionLink href={destination(target,row.payload.entityId,destination('notifications',id,back))}>{t('notificationTarget')}</ActionLink>}
            {!row.readAt && <ReadAction id={id} onSuccess={load.retry} />}</ActionGroup>
        </div>}
    </Surface>
  </>;
}
