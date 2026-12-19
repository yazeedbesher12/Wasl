'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import type { SchoolSummaryDto } from '@wasl/shared';
import { ActionGroup, ActionLink, Badge, Button, ClampedText, Dialog, EmptyState, Icon, Metric, PageHeader, Pagination, SelectField, Surface, Table, TextField } from '@/components/design-system';
import { RoleBanner } from '@/components/design-system/banner';
import { client } from '@/components/connected/session';
import { directoryPath, displaySchoolName, schoolPath, schoolResultCount } from '@/lib/platform/copy';
import { MutationError, RequestState, useLoad, useMutation, usePlatformLanguage } from './state';

const PAGE_SIZE = 10;
const pageSizes = [5, PAGE_SIZE, 25];
type StatusFilter = '' | 'true' | 'false';
function listPath(page: number, search: string, active: StatusFilter, limit = PAGE_SIZE) {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (active) params.set('active', active);
  if (page > 1) params.set('page', String(page));
  if (limit !== PAGE_SIZE) params.set('limit', String(limit));
  return params.size ? directoryPath + '?' + params : directoryPath;
}

export function SchoolStatus({ active }: { active: boolean }) {
  const { t } = usePlatformLanguage();
  return <Badge tone={active ? 'success' : 'warning'}>{t(active ? 'active' : 'suspended')}</Badge>;
}
export function SchoolActions({ school, directory, onChange, showView = false }: { school: SchoolSummaryDto; directory: string; onChange: () => void; showView?: boolean }) {
  const { t, locale } = usePlatformLanguage();
  const [confirm, setConfirm] = useState(false);
  const { run, busy, error, clear } = useMutation();
  const action = school.active ? 'suspend' : 'reactivate';
  const name = displaySchoolName(school, locale);
  return <ActionGroup compact={showView}>
    {showView && <ActionLink variant="quiet" href={schoolPath(school.id, directory)}>{t('view')}<span className="sr-only"> {name}</span></ActionLink>}
    <ActionLink variant={showView ? 'quiet' : 'primary'} href={schoolPath(school.id, directory, true)}>{!showView && <Icon name="edit" />}{t('edit')}<span className="sr-only"> {name}</span></ActionLink>
    <Button variant={showView ? 'quiet' : 'secondary'} onClick={() => { clear(); setConfirm(true); }}>{t(action)}<span className="sr-only"> {name}</span></Button>
    {confirm && <Dialog title={t(school.active ? 'suspendTitle' : 'reactivateTitle')} closeLabel={t('close')} busy={busy} onClose={() => setConfirm(false)}>
      <MutationError error={error} />
      <p className="platform-confirm-name"><bdi>{name}</bdi></p>
      <p>{t(school.active ? 'suspendBody' : 'reactivateBody')}</p>
      <div className="ds-actions">
        <Button disabled={busy} onClick={() => setConfirm(false)}>{t('cancel')}</Button>
        <Button variant={school.active ? 'danger' : 'primary'} disabled={busy} onClick={async () => {
          const changed = await run(() => client.updateSchool(school.id, { active: !school.active }), school.active ? 'suspendedNotice' : 'reactivatedNotice');
          if (changed) { setConfirm(false); onChange(); }
        }}>{busy ? t('saving') : t(action)}</Button>
      </div>
    </Dialog>}
  </ActionGroup>;
}

function SchoolsTable({ rows, directory = directoryPath, recent = false, onChange }: { rows: SchoolSummaryDto[]; directory?: string; recent?: boolean; onChange: () => void }) {
  const { t, locale, date, number } = usePlatformLanguage();
  const columns = recent ? [t('school'), t('status'), t('dateAdded')] :
    [t('school'), t('status'), t('teachers'), t('students'), t('dateAdded'), t('actions')];
  return <Table label={t(recent ? 'recent' : 'schoolDirectory')} columns={columns} className={recent ? '' : 'platform-directory-table'} density="compact">{rows.map(school => {
    const name = displaySchoolName(school, locale);
    return <tr role="row" key={school.id}>
      <th scope="row" role="rowheader"><Link className="platform-school-link" href={schoolPath(school.id, directory)}><span className="ds-icon-tile"><Icon name="school" /></span><ClampedText text={name} /></Link></th>
      <td role="cell" data-label={t('status')}><SchoolStatus active={school.active} /></td>
      {!recent && <><td role="cell" data-label={t('teachers')}>{number(school.teacherCount)}</td><td role="cell" data-label={t('students')}>{number(school.studentCount)}</td></>}
      <td role="cell" data-label={t('dateAdded')}><time dateTime={school.createdAt}>{date(school.createdAt)}</time></td>
      {!recent && <td role="cell"><SchoolActions school={school} directory={directory} showView onChange={onChange} /></td>}
    </tr>;
  })}</Table>;
}

async function loadOverview() {
  const limit = 100;
  const first = await client.schools({ page: 1, limit, sort: 'id' });
  const schools = new Map(first.items.map(school => [school.id, school]));
  for (let page = 2; (page - 1) * limit < first.total; page++) {
    const next = await client.schools({ page, limit, sort: 'id' });
    for (const school of next.items) schools.set(school.id, school);
  }
  const items = [...schools.values()];
  return {
    total: first.total,
    complete: items.length === first.total,
    items: items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

export function Dashboard() {
  const { t, number } = usePlatformLanguage();
  const { data, error, retry } = useLoad(loadOverview);
  const active = data?.items.filter(school => school.active).length ?? 0;
  const suspended = (data?.items.length ?? 0) - active;
  const count = (field: 'studentCount' | 'teacherCount') => data?.items.reduce((sum, school) => sum + school[field], 0) ?? 0;
  return <>
    <RoleBanner tone="platform" title={t('overview')} description={t('overviewDescription')} actions={<ActionLink href={directoryPath + '/new'} variant="primary"><Icon name="plus" />{t('add')}</ActionLink>} />
    {!data ? <Surface><RequestState error={error} retry={retry} /></Surface> : <>
      <div className="platform-metrics">
        <Metric icon="school" label={t('total')} value={number(data.total)} />
        {data.complete && <>
          <Metric tone="success" icon="check" label={t('activeSchools')} value={number(active)} />
          <Metric tone="warning" icon="paused" label={t('suspendedSchools')} value={number(suspended)} />
          <Metric icon="users" label={t('teachers')} value={number(count('teacherCount'))} />
          <Metric icon="cap" label={t('students')} value={number(count('studentCount'))} />
        </>}
      </div>
      {data.complete && <p className="platform-metric-note">{t('totalsHelp')}</p>}
      <div className="platform-dashboard-grid">
        <Surface title={t('recent')} description={t('recentDescription')} actions={<ActionLink href={directoryPath} variant="quiet">{t('browse')}<Icon name="next" /></ActionLink>}>
          {data.items.length ? <SchoolsTable rows={data.items.slice(0, 6)} recent onChange={retry} /> : <EmptyState icon="school" title={t('noSchools')} description={t('noSchoolsBody')} />}
        </Surface>
        <div className="platform-stack">
          {data.complete && <Surface title={t('distribution')}>
            <div className="ds-surface-body platform-access">
              {data.total > 0 && <div className="platform-access-bar" aria-hidden="true"><span style={{ width: `${active / data.total * 100}%` }} /></div>}
              <Link href={listPath(1, '', 'true')}><SchoolStatus active /><strong>{number(active)}</strong><Icon name="next" /></Link>
              <Link href={listPath(1, '', 'false')}><SchoolStatus active={false} /><strong>{number(suspended)}</strong><Icon name="next" /></Link>
            </div>
          </Surface>}
          <Surface title={t('quickActions')}><div className="ds-surface-body platform-shortcuts">
            <ActionLink href={directoryPath + '/new'}><Icon name="plus" />{t('add')}</ActionLink>
            <ActionLink href={directoryPath}><Icon name="school" />{t('schoolDirectory')}</ActionLink>
          </div></Surface>
        </div>
      </div>
    </>}
  </>;
}

export function SchoolsDirectory() {
  const { t, number, locale } = usePlatformLanguage();
  const router = useRouter();
  const params = useSearchParams();
  const search = (params.get('search') ?? '').trim().slice(0, 200);
  const filter = params.get('active');
  const active: StatusFilter = filter === 'true' || filter === 'false' ? filter : '';
  const rawPage = Number(params.get('page'));
  const page = Number.isInteger(rawPage) && rawPage > 0 && rawPage <= 1000000 ? rawPage : 1;
  const requestedLimit = Number(params.get('limit'));
  const limit = pageSizes.includes(requestedLimit) ? requestedLimit : PAGE_SIZE;
  const read = useCallback(() => client.schools({ page, limit, search: search || undefined, active: active || undefined }), [page, limit, search, active]);
  const { data, error, retry } = useLoad(read);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / limit));
  const directory = listPath(page, search, active, limit);
  const create = directoryPath + '/new' + (directory === directoryPath ? '' : '?' + new URLSearchParams({ returnTo: directory }));
  return <>
    <PageHeader title={t('schools')} description={t('directoryDescription')} actions={<ActionLink href={create} variant="primary"><Icon name="plus" />{t('add')}</ActionLink>} />
    <Surface title={t('schoolDirectory')}>
      <form key={search + ':' + active} className="platform-filters" role="search" onSubmit={event => {
        event.preventDefault();
        const value = String(new FormData(event.currentTarget).get('search') ?? '').trim();
        router.push(listPath(1, value, active, limit));
      }}>
        <div className="platform-search-tools">
          <TextField label={t('search')} name="search" type="search" maxLength={200} defaultValue={search} placeholder={t('searchPlaceholder')} dir="auto" />
          <Button type="submit"><Icon name="search" />{t('searchAction')}</Button>
        </div>
        <SelectField label={t('status')} value={active} onChange={event => {
          const value = event.target.value as StatusFilter;
          const pendingSearch = String(new FormData(event.target.form ?? undefined).get('search') ?? search).trim();
          router.push(listPath(1, pendingSearch, value, limit));
        }}>
          <option value="">{t('allStatuses')}</option><option value="true">{t('active')}</option><option value="false">{t('suspended')}</option>
        </SelectField>
        <SelectField label={t('pageSize')} value={limit} onChange={event => router.push(listPath(1, search, active, Number(event.target.value)))}>
          {pageSizes.map(size => <option key={size} value={size}>{number(size)}</option>)}
        </SelectField>
        {(search || active) && <ActionLink href={listPath(1, '', '', limit)} variant="quiet">{t('clear')}</ActionLink>}
      </form>
      {!data ? <RequestState error={error} retry={retry} /> : (!data.items.length && page > pages) ?
        <EmptyState title={t('pageUnavailable')} description={t('pageUnavailableBody')}
          actions={<ActionLink href={listPath(pages, search, active, limit)}>{t('lastPage')}</ActionLink>} /> : !data.items.length ?
        <EmptyState icon={search || active ? 'search' : 'school'} title={t(search || active ? 'noMatches' : 'noSchools')}
          description={t(search || active ? 'noMatchesBody' : 'noSchoolsBody')}
          actions={<ActionLink href={search || active ? listPath(1, '', '', limit) : create}>{t(search || active ? 'clear' : 'add')}</ActionLink>} /> : <>
          <SchoolsTable rows={data.items} directory={directory} onChange={retry} />
          <Pagination label={t('pagination')}
            summary={<>
              <span>{t('page')} {number(page)} {t('of')} {number(pages)}</span>
              <span>{t('showing')} <bdi dir="ltr">{number((page - 1) * limit + 1)}–{number((page - 1) * limit + data.items.length)}</bdi></span>
              <span>{schoolResultCount(locale, data.total)}</span>
            </>}
            previous={{ label: t('previous'), href: page > 1 ? listPath(page - 1, search, active, limit) : undefined }}
            next={{ label: t('next'), href: page < pages ? listPath(page + 1, search, active, limit) : undefined }} />
        </>}
    </Surface>
  </>;
}
