
'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { localeDirection, localizedSchoolName } from '@wasl/shared';
import { ActionLink, Button, Dialog, Feedback, Icon, Loading, SideNavigation, Workspace } from '@/components/design-system';
import type { IconName } from '@/components/design-system';
import { home, useApiSession } from '@/components/connected/session';
import { groups, href, isLegacy } from './model';
import { SchoolNotices, useSchoolLanguage } from './state';

const icons: Record<string, IconName> = {
  dashboard: 'dashboard', students: 'users', parents: 'users', enrollments: 'cap', links: 'users',
  teachers: 'users', assignments: 'cap', years: 'school', semesters: 'school', grades: 'cap',
  sections: 'school', subjects: 'cap', announcements: 'alert', notifications: 'alert', memberships: 'users', profile: 'user',
  timetable: 'calendar', attendance: 'attendance', alerts: 'flag', import: 'upload',
  skills: 'star', discussions: 'chat',
};
export function LanguageOptions() {
  return <><option value="ar" lang="ar">العربية</option><option value="en" lang="en">English</option></>;
}
export function SchoolShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const key = pathname.split('/')[2] || 'dashboard';
  if (isLegacy(key)) return children;
  return <AuthenticatedSchool route={key} pathname={pathname}>{children}</AuthenticatedSchool>;
}
function AuthenticatedSchool({ route, pathname, children }: { route: string; pathname: string; children: ReactNode }) {
  const session = useApiSession();
  const { t, locale } = useSchoolLanguage();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    if (session.ready && !session.user && !session.error) router.replace('/login');
  }, [router, session.ready, session.user, session.error]);
  useEffect(() => { setDrawer(false); }, [pathname]);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 881px)');
    const close = () => { if (desktop.matches) setDrawer(false); };
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, []);
  const active = ({ settings: 'profile', classes: 'assignments' } as Record<string, string>)[route] ?? route;
  const user = session.user;
  const membership = user?.memberships.find(m => m.schoolId === user.activeSchoolId && m.role === user.activeRole);
  const schoolName = membership?.schoolName
    ? localizedSchoolName({ name: membership.schoolName, nameAr: membership.schoolNameAr }, locale) : t('workspace');
  const nav = <div className="school-nav"><SideNavigation label={t('navigation')} onNavigate={() => setDrawer(false)}
    groups={groups.map(group => ({ label: t(group.label), expandable: group.label !== 'overview',
      items: group.items.map(key => ({ href: href(key), label: t(key), icon: icons[key], active: active === key })),
    }))} /></div>;
  return <div className="ds-root school-admin" lang={locale} dir={localeDirection(locale)}>
    {user?.activeRole !== 'SCHOOL_ADMIN' ? <div className="school-auth">{!session.ready ? <Loading label={t('loading')} />
      : user ? <Feedback tone="warning" actions={<ActionLink href={home(user.activeRole)}>{t('home')}</ActionLink>}>{t('wrongRole')}</Feedback>
      : session.error ? <Feedback tone="danger" actions={<Button onClick={() => void session.refresh()}>{t('retry')}</Button>}>{t('serviceUnavailable')}</Feedback>
      : <ActionLink href="/login">{t('login')}</ActionLink>}</div>
    : <Workspace skipLabel={t('skip')} pageParam="page" navigation={<>
      <Link className="school-brand" href={href('dashboard')}><span aria-hidden>و</span><strong>{t('brand')}<small>{t('roleName')}</small></strong></Link>
      {nav}
      <div className="school-sidebar-footer"><Button variant="quiet" disabled={session.busy} onClick={() => void session.logout()}><Icon name="logout" />{t('logout')}</Button></div>
    </>} header={<>
      <div className="school-header-start">
        <Button variant="quiet" className="ds-icon-button ds-mobile-trigger" aria-label={t('openMenu')} aria-expanded={drawer}
          aria-controls={drawer ? 'school-navigation-drawer' : undefined} onClick={() => setDrawer(true)}><Icon name="menu" /></Button>
        <bdi title={schoolName}>{schoolName}</bdi>
      </div>
      <div className="school-header-actions">
        <label><span className="sr-only">{t('language')}</span>
          <select value={locale} onChange={event => session.setLocale(event.target.value === 'en' ? 'en' : 'ar')}><LanguageOptions /></select>
        </label>
        <Link className="ds-button ds-button-quiet school-identity" aria-label={t('profile')} href={href('profile')}><Icon name="user" /><bdi title={user.fullName}>{user.fullName}</bdi></Link>
      </div>
    </>}>
      <SchoolNotices key={user.id + ':' + user.activeSchoolId}>{children}</SchoolNotices>
      {drawer && <Dialog drawer id="school-navigation-drawer" title={t('navigation')} closeLabel={t('close')} onClose={() => setDrawer(false)}>
        {nav}
        <Button variant="quiet" onClick={() => void session.logout()} disabled={session.busy}><Icon name="logout" />{t('logout')}</Button>
      </Dialog>}
    </Workspace>}
  </div>;
}
