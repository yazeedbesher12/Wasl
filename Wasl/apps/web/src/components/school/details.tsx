
'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import { ActionGroup, ActionLink, ClampedText, EmptyState, Feedback, Icon, Pagination, Surface, Table } from '@/components/design-system';
import { client } from '@/components/connected/session';
import { all } from '@/lib/connected/http';
import type { Row } from '@/lib/connected/catalog';
import { columns, firstField, newHref, readRecord, recordHref } from './data';
import { countSummary, href, isDirectory, label, references, roles, type Refs } from './model';
import { editable, fieldTitle, NotificationButton, notificationDestination, operations, ScreenHeader, StateButton, Status, Value } from './records';
import { RequestState, useSchoolLanguage, useSchoolLoad } from './state';

export function Details({ area, id, back, query }: { area: string; id: string; back: string; query: string }) {
  const { t, locale } = useSchoolLanguage();
  const read = useCallback(() => readRecord(area, id), [area, id]);
  const load = useSchoolLoad(read);
  const record = load.data?.row;
  const refs = load.data?.refs ?? {};
  const title = record ? label(record, area, refs, locale) : t(area);
  const dataFields = isDirectory(area) || area === 'users'
    ? ['fullName','email','preferredLanguage','accountStatus']
    : area === 'subjects' ? ['nameAr','nameEn','code'] :
      area === 'announcements' ? ['title','sectionSubjectId','status','publishedAt','createdAt'] :
      columns(area).map(field => field === firstField ? 'name' : field);
  const self = recordHref(area,id,back);
  return <>
    <ScreenHeader area={area} title={<ClampedText text={title} />} back={back} actions={record && editable(area, record) ?
      <ActionLink variant="primary" href={recordHref(area,id,back,'/edit')}><Icon name="edit" />{t('edit')}</ActionLink> : undefined} />
    {!record ? <Surface><RequestState error={load.error} retry={load.retry} /></Surface> :
      <div className="school-stack">
        <Surface title={t('details')} actions={<ActionGroup>{operations(area,record).map(op => <StateButton key={op.title} operation={op} name={title} onChange={load.retry} />)}</ActionGroup>}>
          <div className="ds-surface-body school-stack">
            <dl className="school-details">{dataFields.map(field => <div key={field}><dt>{t(fieldTitle(area,field))}</dt>
              <dd><Value row={record} area={area} field={field} refs={refs} /></dd></div>)}</dl>
            {area === 'announcements' && <div><h3>{t('body')}</h3><bdi className="school-text">{String(record.body ?? '')}</bdi></div>}
            {area === 'enrollments' && <Feedback>{t('transferHelp')}</Feedback>}
          </div>
        </Surface>
        <AcademicRelationships area={area} row={record} back={self} refs={refs} />
        {(isDirectory(area) || area === 'users') && <PersonRelationships area={area} person={record} back={self} />}
        {area === 'assignments' && <Roster id={id} back={self} query={query} />}
      </div>}
  </>;
}

function AcademicRelationships({ area, row, back, refs }: { area: string; row: Row; back: string; refs: Refs }) {
  const { t } = useSchoolLanguage();
  const openYear = !refs.years?.get(String(row.academicYearId))?.archived;
  const links: { area: string; field: string; create?: boolean }[] = area === 'years' ?
    [{ area: 'semesters', field: 'academicYearId', create: !row.archived }, { area: 'sections', field: 'academicYearId', create: !row.archived }] :
    area === 'grades' ? [{ area: 'sections', field: 'gradeId', create: true }] :
    area === 'sections' ? [{ area: 'assignments', field: 'sectionId', create: openYear }, { area: 'enrollments', field: 'sectionId', create: openYear }, { area: 'subjects', field: 'sectionId' }] :
    area === 'subjects' ? [{ area: 'assignments', field: 'subjectId', create: true }] : [];
  if (!links.length) return null;
  return <Surface title={t('records')}>
    <ul className="ds-surface-body school-related">{links.map(item => {
      const params = new URLSearchParams({ [item.field]: row.id });
      return <li key={item.area}>
        <Link href={href(item.area, '', params)}>{t(item.area)}</Link>
        {item.create && <ActionLink variant="quiet" href={newHref(item.area,back,params)}><Icon name="plus" />{t('new')}<span className="sr-only"> {t(item.area)}</span></ActionLink>}
      </li>;
    })}</ul>
  </Surface>;
}

type Related = { key: string; items: Row[]; field: string; refs: Refs };
async function personRecords(area: string, person: Row) {
  const membershipQuery = isDirectory(area) ? '?role=' + roles[area] + '&sort=id' : '?sort=id';
  const config = [
    ...(area === 'teachers' ? [{ key:'assignments', path:'section-subjects', field:'teacherId', refs:['sections','grades','years','subjects'] }] : []),
    ...(area === 'students' ? [{ key:'enrollments', path:'enrollments', field:'studentId', refs:['students','sections','grades','years'] }] : []),
    ...(area === 'students' || area === 'parents' ? [{ key:'links', path:'parent-links', field: area === 'students' ? 'studentId' : 'parentId', refs:['students','parents'] }] : []),
  ];
  const [members, related] = await Promise.all([
    all<Row>('memberships' + membershipQuery).then(rows => rows.filter(row => row.userId === person.id)),
    Promise.all(config.map(async ({ key,path,field,refs }): Promise<Related> => {
      const [items, available] = await Promise.all([all<Row>(path + '?sort=id'), references(refs)]);
      return { key, field, items: items.filter(row => row[field] === person.id), refs: available };
    })),
  ]);
  return { members, related };
}

function PersonRelationships({ area, person, back }: { area: string; person: Row; back: string }) {
  const { t, locale, number } = useSchoolLanguage();
  const load = useSchoolLoad(useCallback(() => personRecords(area,person), [area,person]));
  const data = load.data;
  if (!data) return <Surface><RequestState error={load.error} retry={load.retry} /></Surface>;
  return <>
    <Surface title={t('memberships')} actions={(!isDirectory(area) || !data.members.length) &&
      <ActionLink href={href('memberships','/new',new URLSearchParams({
        from: back, email: String(person.email ?? ''), ...(isDirectory(area) ? { role: roles[area] } : {}),
      }))}>{t('grant')}</ActionLink>}>
      <div className="ds-surface-body">
        {data.members.length ? <ul className="school-related">{data.members.map(row =>
          <li key={row.id}><ActionGroup><Link href={recordHref('memberships',row.id,back)}>{t(String(row.role))}</Link>
            <Status value={row.active ? 'accessActive' : 'accessInactive'} /></ActionGroup>
            {operations('memberships',row).map(op => <StateButton key={op.title} operation={op} name={String(person.fullName ?? '')} onChange={load.retry} compact />)}</li>)}</ul>
          : <p>{t('empty')}</p>}
      </div>
    </Surface>
    {data.related.map(group => {
      const context = new URLSearchParams({ [group.field]: person.id });
      return <Surface key={group.key} title={t(group.key)} actions={<ActionGroup>
        <ActionLink variant="quiet" href={href(group.key,'',context)}>{t('view')}<span className="sr-only"> {t(group.key)}</span> · {number(group.items.length)}</ActionLink>
        {person.active !== false && data.members.some(member => member.active) &&
          <ActionLink href={newHref(group.key,back,context)}><Icon name="plus" />{t('new')}<span className="sr-only"> {t(group.key)}</span></ActionLink>}
      </ActionGroup>}>
        <div className="ds-surface-body">
          {group.items.length ? <ul className="school-related">{group.items.slice(0,6).map(record => <li key={record.id}>
            <Link href={recordHref(group.key,record.id,back)}><ClampedText text={label(record,group.key,group.refs,locale)} /></Link>
            {typeof record.status === 'string' && <Status value={record.status} />}
          </li>)}</ul> : <p>{t('empty')}</p>}
        </div>
      </Surface>;
    })}
  </>;
}

function Roster({ id, back, query }: { id: string; back: string; query: string }) {
  const { t, locale } = useSchoolLanguage();
  const page = Math.max(1, Math.min(1000000, Number.parseInt(new URLSearchParams(query).get('rosterPage') ?? '1',10) || 1));
  const limit = 15;
  const roster = useSchoolLoad(useCallback(() => client.roster(id,{ page,limit }), [id,page]));
  const pageLink = (next: number) => back + (back.includes('?') ? '&' : '?') + 'rosterPage=' + next + '#roster';
  return <Surface title={t('roster')} id="roster">
    {!roster.data ? <RequestState error={roster.error} retry={roster.retry} /> :
      roster.data.items.length ? <>
        <Table label={t('roster')} columns={[t('studentId'),t('status')]} className="school-table" density="compact">{roster.data.items.map(entry =>
          <tr role="row" key={entry.enrollment.id}><th role="rowheader" scope="row"><Link href={recordHref('students',entry.student.id,back)}><ClampedText text={entry.student.fullName} /></Link></th>
            <td role="cell" data-label={t('status')}><Status value={entry.enrollment.status} /></td></tr>)}</Table>
        <Pagination label={t('pagination')} summary={countSummary(locale,roster.data.total,(page - 1) * limit + 1,Math.min(roster.data.total,page * limit))}
          previous={{ label:t('previous'), href:page > 1 ? pageLink(page - 1) : undefined }}
          next={{ label:t('next'), href:page * limit < roster.data.total ? pageLink(page + 1) : undefined }} />
      </> : <EmptyState title={t('empty')} />}
  </Surface>;
}

async function notificationById(id: string) {
  const limit = 100;
  for (let page = 1; ; page++) {
    const response = await client.notifications({ page, limit, sort: 'id' });
    const match = response.items.find(row => row.id === id);
    if (match) return { row: match as unknown as Row };
    if (page * limit >= response.total || !response.items.length) return {};
  }
}
export function NotificationPreview({ id, back }: { id: string; back: string }) {
  const { t, locale, date } = useSchoolLanguage();
  const load = useSchoolLoad(useCallback(() => notificationById(id), [id]));
  const row = load.data?.row;
  const title = row ? label(row,'notifications',{},locale) : t('notification');
  const destination = row ? notificationDestination(row) : undefined;
  return <>
    <ScreenHeader area="notifications" title={title} back={back} />
    <Surface title={t('notification')}>
      {!load.data ? <RequestState error={load.error} retry={load.retry} /> :
        !row ? <EmptyState title={t('recordUnavailable')} /> :
        <div className="ds-surface-body school-stack"><dl className="school-details">
          <div><dt>{t('received')}</dt><dd><time dateTime={String(row.createdAt)}>{date(String(row.createdAt),true)}</time></dd></div>
          <div><dt>{t('readState')}</dt><dd><Status value={row.readAt ? 'read' : 'unread'} /></dd></div>
        </dl><ActionGroup>
          {destination && <ActionLink href={recordHref('announcements', destination.split('/').at(-1)!, recordHref('notifications',id,back))}>{t('target')}</ActionLink>}
          <NotificationButton row={row} onChange={load.retry} />
        </ActionGroup></div>}
    </Surface>
  </>;
}
