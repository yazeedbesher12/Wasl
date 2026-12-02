
'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ActionGroup, ActionLink, Badge, Breadcrumbs, Button, ClampedText, Dialog, EmptyState, Icon, PageHeader, Pagination, SelectField, Surface, Table, TextField } from '@/components/design-system';
import { client } from '@/components/connected/session';
import { api } from '@/lib/connected/http';
import type { Row } from '@/lib/connected/catalog';
import { columns, filterLabel, filterSources, filters, firstField, listHref, newHref, optionLabel, pageSize, readFilters, readList, recordHref } from './data';
import { countSummary, href, isDirectory, label, relationships, references, resource, roles, type Refs } from './model';
import { MutationError, RequestState, useSchoolLanguage, useSchoolLoad, useSchoolMutation } from './state';

export function ScreenHeader({ area, title, back, description, actions }: { area?: string; title: ReactNode; back?: string; description?: string; actions?: ReactNode }) {
  const { t } = useSchoolLanguage();
  const returnArea = back?.split(/[/?]/)[2] ?? area;
  return <>
    {area && <Breadcrumbs label={t('breadcrumbs')} items={[{ title: t('overview'), href: href('dashboard') },
      ...(back ? [{ title: t(returnArea ?? area), href: back }, { title }] : [{ title }])]} />}
    <PageHeader title={title} description={description} actions={back || actions ? <>
      {back && <ActionLink href={back}><Icon name="back" />{t('back')}</ActionLink>}{actions}
    </> : undefined} />
  </>;
}

export function Status({ value }: { value: string }) {
  const { t } = useSchoolLanguage();
  const tone = ['ACTIVE','VERIFIED','PUBLISHED','accessActive','globalActive','openYear','read'].includes(value) ? 'success'
    : ['PENDING','TRANSFERRED','DRAFT','unread','closedYear'].includes(value) ? 'warning'
    : ['REJECTED','WITHDRAWN','accessInactive','globalInactive'].includes(value) ? 'danger' : 'neutral';
  return <Badge tone={tone}>{t(value)}</Badge>;
}

export function fieldTitle(key: string, field: string) {
  if (field === firstField) return key === 'notifications' ? 'notification' : isDirectory(key) || key === 'users' ? 'fullName' : key === 'announcements' ? 'title' : 'name';
  return field === 'sectionSubjectId' ? 'audience' : key === 'memberships' && field === 'active' ? 'membershipStatus' : field;
}

export function Value({ row, field, area, refs, people = [], compact = false }: { row: Row; field: string; area: string; refs: Refs; people?: Row[]; compact?: boolean }) {
  const { t, locale, date, number } = useSchoolLanguage();
  const value = row[field];
  if (field === firstField) {
    const text = label(row, area, refs, locale);
    return compact ? <ClampedText text={text} /> : <bdi>{text}</bdi>;
  }
  if (field === 'accountStatus' || field === 'active' || field === 'membershipStatus') {
    const active = field === 'membershipStatus' ? people.find(m => m.userId === row.id)?.active : row.active;
    return typeof active === 'boolean' ? <Status value={field === 'accountStatus' ? (active ? 'globalActive' : 'globalInactive') : (active ? 'accessActive' : 'accessInactive')} /> : t('missing');
  }
  if (field === 'archived') return <Status value={row.archived ? 'closedYear' : 'openYear'} />;
  if (field === 'readState') return <Status value={row.readAt ? 'read' : 'unread'} />;
  if (field === 'sectionSubjectId' && !value) return t('wholeSchool');
  if (field === 'teacherId' && !value) return t('teacherNone');
  if (value === undefined || value === null || value === '') return t('missing');
  if (field === 'status') return <Status value={String(value)} />;
  if (field === 'role') return t(String(value));
  if (field === 'preferredLanguage') return t(value === 'en' ? 'english' : 'arabic');
  if (field.endsWith('Date') || field.endsWith('At')) return <time dateTime={String(value)}>{date(String(value), field.endsWith('At'))}</time>;
  if (field === 'email' || field === 'code') return <bdi dir="ltr">{String(value)}</bdi>;
  if (relationships[field]) {
    const source = relationships[field];
    const reference = refs[source]?.get(String(value));
    if (!reference) return t('unavailableRelation');
    const name = label(reference, source, refs, locale);
    const content = compact ? <ClampedText text={name} /> : <bdi>{name}</bdi>;
    return compact ? content : <Link className="school-inline-link" href={href(source, '/' + reference.id)}>{content}</Link>;
  }
  return typeof value === 'number' ? number(value) : <bdi>{String(value)}</bdi>;
}

type Operation = { title: string; description: string; work: () => Promise<unknown>; danger?: boolean };
export function StateButton({ operation, name, onChange, compact = false }: { operation: Operation; name: string; onChange: () => void; compact?: boolean }) {
  const { t } = useSchoolLanguage();
  const [show, setShow] = useState(false);
  const mutation = useSchoolMutation();
  return <>
    <Button variant={compact ? 'quiet' : 'secondary'} onClick={() => { mutation.clear(); setShow(true); }}>{t(operation.title)}<span className="sr-only"> {name}</span></Button>
    {show && <Dialog title={t(operation.title)} closeLabel={t('close')} busy={mutation.busy} onClose={() => setShow(false)}>
      <MutationError error={mutation.error} />
      <p><strong><bdi>{name}</bdi></strong></p><p>{t(operation.description)}</p>
      <ActionGroup><Button onClick={() => setShow(false)} disabled={mutation.busy}>{t('cancel')}</Button>
        <Button variant={operation.danger ? 'danger' : 'primary'} disabled={mutation.busy} onClick={async () => {
          const done = await mutation.run(async () => { await operation.work(); return true; });
          if (done) { setShow(false); onChange(); }
        }}>{t(mutation.busy ? 'saving' : operation.title)}</Button></ActionGroup>
    </Dialog>}
  </>;
}
export function operations(area: string, row: Row): Operation[] {
  const patch = (body: object) => api(resource(area).path + '/' + row.id, 'PATCH', body);
  if (area === 'memberships') return [{
    title: row.active ? 'disable' : 'enable', description: row.active ? 'disableHelp' : 'enableHelp',
    danger: !!row.active, work: () => patch({ active: !row.active }),
  }];
  if (area === 'years') return [{
    title: row.archived ? 'restore' : 'archive', description: row.archived ? 'restoreYear' : 'archiveYear',
    danger: !row.archived, work: () => patch({ archived: !row.archived }),
  }];
  if (area === 'links') return [
    ...(row.status !== 'VERIFIED' ? [{ title: 'verify', description: 'verifyHelp', work: () => patch({ status: 'VERIFIED' }) }] : []),
    ...(row.status !== 'REJECTED' ? [{
      title: row.status === 'VERIFIED' ? 'revoke' : 'reject', description: row.status === 'VERIFIED' ? 'revokeHelp' : 'rejectHelp',
      danger: true, work: () => patch({ status: 'REJECTED' }),
    }] : []),
  ];
  if (area === 'announcements' && (row.status === 'DRAFT' || row.status === 'PUBLISHED')) {
    const publish = row.status === 'DRAFT';
    return [{
      title: publish ? 'publish' : 'archive', description: publish ? 'publishHelp' : 'archiveAnnouncement',
      danger: !publish, work: () => api('announcements/' + row.id + (publish ? '/publish' : '/archive'), 'POST'),
    }];
  }
  return [];
}
export function editable(area: string, row: Row) {
  return resource(area).edit?.includes('SCHOOL_ADMIN') && (area !== 'announcements' || row.status === 'DRAFT');
}

export function NotificationButton({ row, onChange }: { row?: Row; onChange: () => void }) {
  const { t } = useSchoolLanguage();
  const mutation = useSchoolMutation();
  if (row?.readAt) return null;
  return <>
    <Button variant={row ? 'quiet' : 'secondary'} disabled={mutation.busy} onClick={async () => {
      const updated = await mutation.run(async () => {
        if (row) await client.readNotification(row.id);
        else await client.readAllNotifications();
        return true;
      });
      if (updated) onChange();
    }}>{t(row ? 'markRead' : 'markAll')}</Button>
    <MutationError error={mutation.error} />
  </>;
}
export function notificationDestination(row: Row) {
  const payload = row.payload as { entityId?: string } | undefined;
  return row.type === 'ANNOUNCEMENT_PUBLISHED' && payload?.entityId ? href('announcements', '/' + encodeURIComponent(payload.entityId)) : undefined;
}

function DirectoryFilters({ area, query }: { area: string; query: string }) {
  const { locale, t } = useSchoolLanguage();
  const params = new URLSearchParams(query);
  const selected = readFilters(area, params);
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const search = useRef<HTMLInputElement>(null);
  const load = useCallback(() => references(filterSources(area)), [area]);
  const lookup = useSchoolLoad(load);
  const committed = params.get('search') ?? '';
  useEffect(() => { if (search.current && document.activeElement !== search.current) search.current.value = committed; }, [committed]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearTimeout(timer.current);
    const values = new URLSearchParams();
    for (const [key,value] of new FormData(event.currentTarget)) values.set(key, String(value));
    router.push(listHref(area, values), { scroll: false });
  };
  return <form className="school-filter ds-surface-body" onSubmit={apply}>
    <TextField ref={search} type="search" name="search" label={t('search')} placeholder={t('searchHint')} defaultValue={committed} maxLength={200} dir="auto"
      onChange={event => {
        clearTimeout(timer.current);
        const next = new URLSearchParams(query);
        next.set('search', event.currentTarget.value);
        timer.current = setTimeout(() => router.replace(listHref(area, next), { scroll: false }), 320);
      }} />
    {filters(area).map(filter => <FilterSelect key={filter.name + ':' + selected[filter.name]} name={filter.name}
      label={filterLabel(locale, filter.name)} initial={selected[filter.name]}>
      <option value="">{t('all')}</option>
      {filter.options?.map(value => <option key={value} value={value}>{optionLabel(locale, filter.name, value)}</option>)}
      {filter.source && [...(lookup.data?.[filter.source]?.values() ?? [])].map(row =>
        <option key={row.id} value={row.id}>{label(row, filter.source!, lookup.data!, locale)}</option>)}
    </FilterSelect>)}
    <div className="school-filter-actions"><Button type="submit">{t('apply')}</Button>
      {query && <ActionLink href={href(area)} variant="quiet">{t('clear')}</ActionLink>}</div>
  </form>;
}

function FilterSelect({ name, label, initial, children }: { name: string; label: string; initial: string; children: ReactNode }) {
  const [value, setValue] = useState(initial);
  return <SelectField name={name} label={label} value={value} onChange={event => setValue(event.target.value)}>{children}</SelectField>;
}

export function Directory({ area, query }: { area: string; query: string }) {
  const { locale, t, number } = useSchoolLanguage();
  const load = useCallback(() => readList(area, new URLSearchParams(query), locale), [area, query, locale]);
  const result = useSchoolLoad(load);
  const inbox = useSchoolLoad(useCallback(() => area === 'notifications' ? client.unreadNotificationCount() : Promise.resolve(undefined), [area]));
  const params = new URLSearchParams(query);
  const data = result.data;
  const visible = columns(area);
  const path = listHref(area, params, Number(params.get('page')) || 1);
  const create = resource(area).create?.includes('SCHOOL_ADMIN');
  const onChange = () => { result.retry(); if (area === 'notifications') inbox.retry(); };
  return <>
    <ScreenHeader area={area} title={t(area)} description={area === 'notifications' && inbox.data ? t('unreadCount') + ' · ' + number(inbox.data.count) : undefined}
      actions={<>
        {create && <ActionLink variant="primary" href={newHref(area, path, params)}><Icon name="plus" />{t('new')}</ActionLink>}
        {(isDirectory(area) || area === 'users') && <ActionLink href={href('memberships','/new',new URLSearchParams({ from: path, ...(isDirectory(area) ? { role: roles[area] } : {}) }))}>{t('grant')}</ActionLink>}
        {area === 'notifications' && !!inbox.data?.count && <NotificationButton onChange={onChange} />}
      </>} />
    <Surface>
      <DirectoryFilters key={area} area={area} query={query} />
      {!data ? <RequestState error={result.error} retry={result.retry} /> :
        data.items.length ? <Table label={t(area)} columns={[...visible.map(field => t(fieldTitle(area, field))), t('actions')]} className="school-table" density="compact">{data.items.map(row => {
          const name = label(row, area, data.refs, locale);
          const detail = recordHref(area, row.id, path);
          const member = isDirectory(area) ? data.people.find(membership => membership.userId === row.id) : undefined;
          const rowOperations = member ? operations('memberships', member) : operations(area, row);
          return <tr role="row" key={row.id}>{visible.map((field,index) => {
            const value = <Value row={row} field={field} area={area} refs={data.refs} people={data.people} compact />;
            return index === 0 ? <th role="rowheader" scope="row" key={field}><Link href={detail}>{value}</Link></th> :
              <td role="cell" key={field} data-label={t(fieldTitle(area, field))}>{value}</td>;
          })}
            <td role="cell"><ActionGroup compact>
              <ActionLink variant="quiet" href={detail}>{t('view')}<span className="sr-only"> {name}</span></ActionLink>
              {editable(area,row) && <ActionLink variant="quiet" href={recordHref(area,row.id,path,'/edit')}>{t('edit')}<span className="sr-only"> {name}</span></ActionLink>}
              {rowOperations.map(op => <StateButton key={op.title} operation={op} name={name} onChange={onChange} compact />)}
              {area === 'notifications' && <NotificationButton row={row} onChange={onChange} />}
            </ActionGroup></td>
          </tr>;
        })}</Table> : <EmptyState title={t(query ? 'noMatches' : 'empty')} actions={query ? <ActionLink href={href(area)}>{t('clear')}</ActionLink> : undefined} />}
      {data && <Pagination label={t('pagination')} summary={countSummary(locale,data.total,data.items.length ? (data.page - 1) * pageSize + 1 : 0,Math.min(data.total,data.page * pageSize))}
        previous={{ label:t('previous'), href:data.page > 1 ? listHref(area,params,data.page - 1) : undefined }}
        next={{ label:t('next'), href:data.page * pageSize < data.total ? listHref(area,params,data.page + 1) : undefined }} />}
    </Surface>
  </>;
}
