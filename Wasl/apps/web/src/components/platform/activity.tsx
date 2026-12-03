'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';
import { ACTIVITY_ACTIONS, formatSchoolDate, type ActivityAction, type ActivityEventDto } from '@wasl/shared';
import { Badge, EmptyState, Icon, PageHeader, Pagination, SelectField, Surface, Table, type IconName } from '@/components/design-system';
import { client } from '@/components/connected/session';
import { displaySchoolName, schoolPath, type CopyKey } from '@/lib/platform/copy';
import { RequestState, useLoad, usePlatformLanguage } from './state';

const PAGE_SIZE = 20;
const activityPath = '/admin/activity';
const look: Record<ActivityAction, { icon: IconName; tone: 'neutral' | 'success' | 'warning' }> = {
  SCHOOL_CREATED: { icon: 'plus', tone: 'success' },
  SCHOOL_UPDATED: { icon: 'edit', tone: 'neutral' },
  SCHOOL_SUSPENDED: { icon: 'paused', tone: 'warning' },
  SCHOOL_REACTIVATED: { icon: 'check', tone: 'success' },
  ADMIN_ASSIGNED: { icon: 'user', tone: 'neutral' },
};
const knownFields = new Set(['nameAr', 'nameEn', 'locale']);
const isAction =(value: string | null): value is ActivityAction => !!value && (ACTIVITY_ACTIONS as readonly string[]).includes(value);
function listPath(page: number, action: ActivityAction | '') {
  const params = new URLSearchParams();
  if (action) params.set('action', action);
  if (page > 1) params.set('page', String(page));
  return params.size ? activityPath + '?' + params : activityPath;
}

export function ActivityLog() {
  const { t, number, locale } = usePlatformLanguage();
  const router = useRouter();
  const params = useSearchParams();
  const rawAction = params.get('action');
  const action = isAction(rawAction) ? rawAction : '';
  const rawPage = Number(params.get('page'));
  const page = Number.isInteger(rawPage) && rawPage > 0 && rawPage <= 1000000 ? rawPage : 1;
  const read = useCallback(() => client.activity({ page, limit: PAGE_SIZE, action: action || undefined }), [page, action]);
  const { data, error, retry } = useLoad(read);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const describe = (event: ActivityEventDto) => {
    if (event.action === 'ADMIN_ASSIGNED') return event.targetUser ? <bdi>{event.targetUser.fullName}</bdi> : t('unknownPerson');
    if (event.action === 'SCHOOL_UPDATED' && event.fields.length) return <>{t('changedFields')}: {event.fields.map(f => knownFields.has(f) ? t(('field_' + f) as CopyKey) : f).join(locale === 'ar' ? '، ' : ', ')}</>;
    return null;
  };
  return <>
    <PageHeader title={t('activity')} description={t('activityDescription')} />
    <Surface title={t('activityLog')}>
      <div className="platform-filters">
        <SelectField label={t('action')} value={action} onChange={event => router.push(listPath(1, isAction(event.target.value) ? event.target.value : ''))}>
          <option value="">{t('allActions')}</option>
          {ACTIVITY_ACTIONS.map(a => <option key={a} value={a}>{t(a)}</option>)}
        </SelectField>
      </div>
      {!data ? <RequestState error={error} retry={retry} /> : !data.items.length ?
        <EmptyState icon="clock" title={t('noActivity')} description={t('noActivityBody')} /> : <>
          <Table label={t('activityLog')} columns={[t('action'), t('school'), t('by'), t('when')]} density="compact">{data.items.map(event => {
            const detail = describe(event);
            return <tr role="row" key={event.id}>
              <th scope="row" role="rowheader">
                <Badge tone={look[event.action].tone}><Icon name={look[event.action].icon} />{t(event.action)}</Badge>
                {detail && <small className="platform-activity-detail">{detail}</small>}
              </th>
              <td role="cell" data-label={t('school')}>{event.school
                ? <Link href={schoolPath(event.school.id)}><bdi>{displaySchoolName(event.school, locale)}</bdi></Link>
                : t('unknownSchool')}</td>
              <td role="cell" data-label={t('by')}>{event.actor ? <bdi>{event.actor.fullName}</bdi> : t('unknownPerson')}</td>
              <td role="cell" data-label={t('when')}><time dateTime={event.createdAt}>{formatSchoolDate(locale, event.createdAt, true)}</time></td>
            </tr>;
          })}</Table>
          <Pagination label={t('pagination')}
            summary={<span>{t('page')} {number(page)} {t('of')} {number(pages)}</span>}
            previous={{ label: t('previous'), href: page > 1 ? listPath(page - 1, action) : undefined }}
            next={{ label: t('next'), href: page < pages ? listPath(page + 1, action) : undefined }} />
        </>}
    </Surface>
  </>;
}
