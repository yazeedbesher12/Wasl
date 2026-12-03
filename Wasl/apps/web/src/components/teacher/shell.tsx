
'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { localeDirection, localizedSchoolName } from '@wasl/shared';
import { ActionLink, Button, Dialog, Feedback, Icon, Loading, SideNavigation, Workspace, type IconName } from '@/components/design-system';
import { home, useApiSession } from '@/components/connected/session';
import { SchoolNotices } from '@/components/school/state';
import { LanguageOptions } from '@/components/school/shell';
import { copy, path, type Area } from './model';

const groups = [
  { label:'overview', items:['dashboard','classes','timetable'] },
  { label:'learning', items:['units','lessons','resources'] },
  { label:'assessmentGroup', items:['banks','questions','assessments','submissions','gradebook'] },
  { label:'learningSupport', items:['attendance','skills','paths','catchup','alerts'] },
  { label:'communication', items:['discussions','announcements','notifications'] },
  { label:'aiGroup', items:['ai'] },
  { label:'personalAccount', items:['profile'] },
] as const;
const icons: Record<Area,IconName> = {
  dashboard:'dashboard', classes:'school', units:'cap', lessons:'cap', resources:'school', banks:'cap', questions:'edit',
  assessments:'edit', submissions:'users', gradebook:'check', announcements:'alert', notifications:'alert', profile:'user',
  timetable:'calendar', attendance:'attendance', skills:'star', paths:'route', catchup:'clock', alerts:'flag', discussions:'chat', ai:'sparkle',
};
export function useTeacherCopy() {
  const { locale } = useApiSession();
  return { locale,t:(key:string) => copy(locale,key) };
}

export function TeacherShell({ children }: { children: ReactNode }) {
  const session = useApiSession();
  const router = useRouter();
  const pathname = usePathname();
  const { t,locale } = useTeacherCopy();
  const [drawer,setDrawer] = useState(false);
  const user = session.user;
  useEffect(() => {
    if (session.ready && !user && !session.error) router.replace('/login');
  },[session.ready,session.error,user,router]);
  useEffect(() => { setDrawer(false); },[pathname]);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 881px)');
    const close = () => { if (desktop.matches) setDrawer(false); };
    desktop.addEventListener('change',close);
    return () => desktop.removeEventListener('change',close);
  },[]);
  const activeSlug = pathname.split('/')[2] || 'dashboard';
  const active = activeSlug === 'settings' ? 'profile' : activeSlug;
  const membership = user?.memberships.find(member => member.role === 'TEACHER' && member.schoolId === user.activeSchoolId);
  const school = membership?.schoolName
    ? localizedSchoolName({ name:membership.schoolName,nameAr:membership.schoolNameAr },locale) : t('workspace');
  const nav = <SideNavigation label={t('navigation')} onNavigate={() => setDrawer(false)} groups={groups.map(group => ({
    label:t(group.label), expandable:group.label !== 'overview',
    items:group.items.map(area => ({ href:path(area),label:t(area),icon:icons[area],active:active === area })),
  }))} />;
  const signOut = <Button variant="quiet" disabled={session.busy} onClick={() => void session.logout()}><Icon name="logout" />{t('logout')}</Button>;
  return <div className="ds-root teacher-workspace" lang={locale} dir={localeDirection(locale)}>
    {user?.activeRole !== 'TEACHER' ? <div className="teacher-auth">
      {!session.ready ? <Loading label={t('loading')} />
        : user ? <Feedback tone="warning" actions={<ActionLink href={home(user.activeRole)}>{t('home')}</ActionLink>}>{t('accessDenied')}</Feedback>
        : session.error ? <Feedback tone="danger" actions={<Button onClick={() => void session.refresh()}>{t('retry')}</Button>}>{t('serviceUnavailable')}</Feedback>
        : <ActionLink href="/login">{t('login')}</ActionLink>}
    </div> : <Workspace skipLabel={t('skip')} pageParam="page" navigation={<>
      <Link className="teacher-brand" href={path('dashboard')}><span aria-hidden="true">و</span><strong>{t('brand')}<small>{t('role')}</small></strong></Link>
      {nav}<div className="teacher-sidebar-footer">{signOut}</div>
    </>} header={<>
      <div className="teacher-header-start">
        <Button className="ds-icon-button ds-mobile-trigger" variant="quiet" aria-label={t('openMenu')}
          aria-expanded={drawer} aria-controls={drawer ? 'teacher-drawer' : undefined} onClick={() => setDrawer(true)}><Icon name="menu" /></Button>
        <bdi title={school}>{school}</bdi>
      </div>
      <div className="teacher-header-actions">
        <label><span className="sr-only">{t('language')}</span>
          <select value={locale} onChange={event => session.setLocale(event.target.value === 'en' ? 'en' : 'ar')}><LanguageOptions /></select></label>
        <Link className="ds-button ds-button-quiet teacher-identity" aria-label={t('profile')} href={path('profile')}><Icon name="user" /><bdi title={user.fullName}>{user.fullName}</bdi></Link>
      </div>
    </>}>
      <SchoolNotices key={user.id + ':' + user.activeSchoolId}>{children}</SchoolNotices>
      {drawer && <Dialog drawer id="teacher-drawer" title={t('role')} closeLabel={t('close')} onClose={() => setDrawer(false)}>{nav}{signOut}</Dialog>}
    </Workspace>}
  </div>;
}
