'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { localeDirection } from '@wasl/shared';
import { ActionLink, Button, Dialog, Feedback, Icon, Loading, SideNavigation, Workspace } from '@/components/design-system';
import { home, useApiSession } from '@/components/connected/session';
import { directoryPath } from '@/lib/platform/copy';
import { PlatformFeedback, usePlatformLanguage } from './state';

const destinations = [
  { href: '/admin', label: 'overview', icon: 'dashboard' },
  { href: directoryPath, label: 'schools', icon: 'school' },
  { href: '/admin/settings', label: 'account', icon: 'user' },
] as const;

export function PlatformShell({ children }: { children: ReactNode }) {
  const session = useApiSession();
  const { t, locale } = usePlatformLanguage();
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const mainRoute = useRef(pathname);
  useEffect(() => {
    if (session.ready && !session.user && !session.error) router.replace('/login');
  }, [session.ready, session.user, session.error, router]);
  useEffect(() => {
    setDrawer(false);
    if (pathname !== mainRoute.current) {
      mainRoute.current = pathname;
      document.getElementById('workspace-content')?.focus({ preventScroll: true });
    }
  }, [pathname]);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 881px)');
    const close = () => { if (desktop.matches) setDrawer(false); };
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, []);

  const authorized = session.user?.activeRole === 'PLATFORM_ADMIN';
  const items = destinations.map(item => ({
    ...item,
    label: t(item.label),
    active: pathname === item.href || (item.href !== '/admin' && pathname.startsWith(item.href + '/')),
  }));
  const nav = <SideNavigation label={t('navigation')} items={items} />;
  const name = session.user?.fullName ?? '';
  const identity = <><span className="platform-avatar" aria-hidden="true">{Array.from(name.trim())[0]?.toLocaleUpperCase() ?? 'و'}</span>
    <span className="platform-identity-copy"><bdi title={name}>{name}</bdi><small>{t('role')}</small></span></>;
  const brand = <Link className="platform-brand" href="/admin"><span aria-hidden="true">و</span><strong>{t('brand')}<small>{t('platform')}</small></strong></Link>;

  return <div className="ds-root platform" lang={locale} dir={localeDirection(locale)}>
    {!authorized ? <div className="platform-auth">
      {!session.ready ? <Loading label={t('loading')} /> : session.user ?
        <Feedback tone="warning" actions={<ActionLink href={home(session.user.activeRole)}>{t('returnHome')}</ActionLink>}>{t('roleRequired')}</Feedback> :
        session.error ? <Feedback tone="danger" actions={<Button onClick={() => void session.refresh()}>{t('retry')}</Button>}>{t('serviceUnavailable')}</Feedback> :
        <ActionLink href="/login">{t('login')}</ActionLink>}
    </div> : <Workspace skipLabel={t('skip')} navigation={<>
      {brand}{nav}
      <div className="platform-side-footer"><Link href="/admin/settings" className="platform-identity" aria-label={t('account')}>{identity}</Link>
        <Button variant="quiet" className="ds-icon-button" onClick={() => void session.logout()} disabled={session.busy} aria-label={t('logout')} title={t('logout')}><Icon name="logout" /></Button>
      </div>
    </>} header={<>
      <div className="platform-top-label">
        <Button variant="quiet" className="ds-icon-button ds-mobile-trigger" onClick={() => setDrawer(true)} aria-label={t('openMenu')} aria-expanded={drawer} aria-controls={drawer ? 'platform-drawer' : undefined}><Icon name="menu" /></Button>
        <span>{items.find(item => item.active)?.label ?? t('platform')}</span>
      </div>
      <div className="platform-top-actions">
        <label className="platform-language"><Icon name="globe" /><span className="sr-only">{t('language')}</span>
          <select value={locale} onChange={event => session.setLocale(event.target.value === 'ar' ? 'ar' : 'en')}>
            <option value="ar" lang="ar">العربية</option><option value="en" lang="en">English</option>
          </select>
        </label>
        <Link href="/admin/settings" className="platform-identity platform-header-identity" aria-label={t('account')}>{identity}</Link>
      </div>
    </>}>
      <PlatformFeedback key={session.user?.id}>{children}</PlatformFeedback>
      {drawer && <Dialog drawer id="platform-drawer" title={t('navigation')} closeLabel={t('close')} onClose={() => setDrawer(false)}>
        <div onClick={event => { if ((event.target as HTMLElement).closest('a')) setDrawer(false); }}>{nav}</div>
        <Button variant="quiet" onClick={() => void session.logout()} disabled={session.busy}><Icon name="logout" />{t('logout')}</Button>
      </Dialog>}
    </Workspace>}
  </div>;
}
