
'use client';

import Link from 'next/link';
import { ActionGroup, ActionLink, Badge, ClampedText, EmptyState, Icon, Metric, Surface } from '@/components/design-system';
import type { IconName } from '@/components/design-system';
import { RoleBanner } from '@/components/design-system/banner';
import { client } from '@/components/connected/session';
import { all } from '@/lib/connected/http';
import type { Row } from '@/lib/connected/catalog';
import { listPage, href } from './model';
import { newHref } from './data';
import { ScreenHeader } from './records';
import { RequestState, useSchoolLanguage, useSchoolLoad } from './state';

async function summary() {
  const [overview, grades, years, semesters, teachers, students] = await Promise.all([
    client.schoolOverview(), listPage('grades',new URLSearchParams({ limit:'1' })),
    all<Row>('academic-years?sort=id'), listPage('semesters',new URLSearchParams({ limit:'1' })),
    listPage('teachers',new URLSearchParams({ role:'TEACHER', active:'true', limit:'1' })),
    listPage('students',new URLSearchParams({ role:'STUDENT', active:'true', limit:'1' })),
  ]);
  return { overview, grades: grades.total, semesters: semesters.total, openYears: years.filter(year => !year.archived).length, teachers: teachers.total, students: students.total };
}

async function communications() {
  const [announcements, count] = await Promise.all([all<Row>('announcements?status=PUBLISHED&sort=id'),client.unreadNotificationCount()]);
  return { rows:announcements.sort((a,b) => String(b.publishedAt).localeCompare(String(a.publishedAt))).slice(0,5), count:count.count };
}

export function Overview() {
  const { t, locale, number, date } = useSchoolLanguage();
  const academic = useSchoolLoad(summary);
  const messages = useSchoolLoad(communications);
  const data = academic.data;
  const overview = data?.overview;
  const metricValues: { key:string; icon:IconName; count:number | undefined }[] = [
    { key:'years', icon:'school', count:overview?.counts.academicYears }, { key:'grades', icon:'cap', count:data?.grades },
    { key:'sections', icon:'school', count:overview?.counts.sections }, { key:'subjects', icon:'cap', count:overview?.counts.subjects },
    { key:'assignments', icon:'cap', count:overview?.counts.assignments }, { key:'enrollmentCount', icon:'users', count:overview?.counts.activeEnrollments },
    { key:'teacherCount', icon:'users', count:data?.teachers }, { key:'studentCount', icon:'users', count:data?.students },
  ];
  const actions = ['students','assignments','announcements'];
  return <>
    <RoleBanner tone="school" title={t('overview')} description={t('dashboardHelp')} />
    <div className="school-stack">
      {!data ? <Surface><RequestState error={academic.error} retry={academic.retry} /></Surface> :
        <div className="school-metrics">{metricValues.map(metric => <Metric key={metric.key} label={t(metric.key)} icon={metric.icon} value={number(metric.count!)} />)}</div>}
      <Surface title={t('quick')}><div className="ds-surface-body"><ActionGroup>{actions.map(key => <ActionLink key={key} href={newHref(key,href(key))}><Icon name="plus" />{t('quick_' + key)}</ActionLink>)}</ActionGroup></div></Surface>
      <div className="school-stack school-columns">
        <Surface title={t('checklist')}>
          {!data ? <RequestState error={academic.error} retry={academic.retry} /> :
            <ul className="ds-surface-body school-related">{[
              ['years',data.openYears],['semesters',data.semesters],['grades',data.grades],['sections',overview!.counts.sections],
              ['subjects',overview!.counts.subjects],['assignments',overview!.counts.assignments],
            ].map(([key,count]) => <li key={key}><Link href={href(String(key))}>{t(String(key))}</Link>
              <Badge tone={count ? 'success' : 'warning'}>{t(count ? 'setupDone' : 'setupMissing')}</Badge></li>)}</ul>}
        </Surface>
        <Surface title={t('recent')} actions={<ActionLink variant="quiet" href={href('notifications')}>{t('unreadCount')}{messages.data ? ' · ' + number(messages.data.count) : ''}</ActionLink>}>
          {!messages.data ? <RequestState error={messages.error} retry={messages.retry} /> : messages.data.rows.length ?
            <ul className="ds-surface-body school-related">{messages.data.rows.map(row => <li key={row.id}>
              <Link href={href('announcements','/' + row.id)}><ClampedText text={String(row.title)} /></Link>
              {!!row.publishedAt && <time dateTime={String(row.publishedAt)}>{date(String(row.publishedAt))}</time>}</li>)}</ul> : <EmptyState title={t('empty')} />}
        </Surface>
      </div>
      <Surface title={t('sectionsOverview')} actions={<ActionLink variant="quiet" href={href('assignments')}>{t('view')}</ActionLink>}>
        {!overview ? <RequestState error={academic.error} retry={academic.retry} /> : overview.classes.length ?
          <ul className="ds-surface-body school-related">{overview.classes.slice(0,6).map(record => <li key={record.assignment.id}>
            <Link href={href('assignments','/' + record.assignment.id)}><ClampedText text={[
              record.academicYear.name, record.grade.name, record.section.name, locale === 'ar' ? record.subject.nameAr : record.subject.nameEn,
            ].join(' · ')} /></Link>
            <bdi>{record.teacher?.fullName ?? t('teacherNone')}</bdi>
          </li>)}</ul> : <EmptyState title={t('empty')} />}
      </Surface>
    </div>
  </>;
}

export function AcademicHub() {
  const { t } = useSchoolLanguage();
  return <><ScreenHeader area="academics" title={t('academics')} />
    <Surface><div className="ds-surface-body school-stack">
      <ActionGroup>{['years','semesters','grades','sections','subjects','assignments','enrollments'].map(key =>
        <ActionLink key={key} href={href(key)}>{t(key)}<Icon name="next" /></ActionLink>)}</ActionGroup>
    </div></Surface></>;
}
