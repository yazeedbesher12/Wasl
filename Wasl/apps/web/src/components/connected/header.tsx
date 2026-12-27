'use client';

import type { Locale, MeDto, Role } from '@wasl/shared';
import { word } from '@/lib/connected/catalog';
import { Avatar } from '../education';

type HeaderProps = {
  user: MeDto | null;
  locale: Locale;
  busy: boolean;
  navigationValue: string;
  destinations: { value: string; label: string }[];
  onNavigate: (value: string) => void;
  onSwitch: (schoolId: string | null, role: Role) => void;
  onLocale: (locale: Locale) => void;
  onSignOut: () => void;
};

/** Presentation only: session changes and unsaved-work guards remain in the workspace. */
export function WorkspaceHeader({ user, locale, busy, navigationValue, destinations, onNavigate, onSwitch, onLocale, onSignOut }: HeaderProps) {
  const ar = locale === 'ar';
  const contextLabel = ar ? 'المدرسة والدور' : 'School and role';
  const membershipLabel = (name: string | null | undefined, role: string) =>
    `${name || (ar ? 'المنصة' : 'Platform')} · ${word(role, ar)}`;
  const selected = user?.memberships.find(m => m.schoolId === user.activeSchoolId && m.role === user.activeRole);

  return <header className="topbar workspace-header">
    <div className="topbar-start header-account">
      <button type="button" className="button secondary signout-button" disabled={busy} onClick={onSignOut}>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M10 17l5-5-5-5M15 12H3M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
        </svg>
        {ar ? 'خروج' : 'Sign out'}
      </button>
      <div className="header-identity">
        {user && <Avatar name={user.fullName} seed={user.id} />}
        <div className="header-identity-copy">
          <strong><bdi>{user?.fullName}</bdi></strong>
          {user?.activeRole && <small>{word(user.activeRole, ar)}</small>}
        </div>
      </div>
    </div>
    <div className="topbar-end header-controls">
      <label className="header-context">
        <span>{contextLabel}</span>
        <select className="context-select" aria-label={contextLabel} disabled={busy}
          title={selected ? membershipLabel(selected.schoolName, selected.role) : undefined}
          value={JSON.stringify({ schoolId: user?.activeSchoolId ?? null, role: user?.activeRole })}
          onChange={event => {
            const context = JSON.parse(event.target.value) as { schoolId: string | null; role: Role };
            onSwitch(context.schoolId, context.role);
          }}>
          {user?.memberships.map(m => <option key={`${m.schoolId}:${m.role}`} value={JSON.stringify({ schoolId: m.schoolId, role: m.role })}>
            {membershipLabel(m.schoolName, m.role)}
          </option>)}
        </select>
      </label>
      <div className="language-switch" role="group" aria-label={ar ? 'اللغة' : 'Language'}>
        <button type="button" lang="ar" aria-pressed={ar} onClick={() => onLocale('ar')}>عربي</button>
        <button type="button" lang="en" aria-pressed={!ar} onClick={() => onLocale('en')}>English</button>
      </div>
      {!!destinations.length && <label className="live-mobile-nav header-navigation">
        <span>{ar ? 'انتقل إلى' : 'Navigate'}</span>
        <select aria-label={ar ? 'انتقل إلى' : 'Navigate'} value={navigationValue} onChange={event => onNavigate(event.target.value)}>
          {destinations.map(destination => <option key={destination.value} value={destination.value}>{destination.label}</option>)}
        </select>
      </label>}
    </div>
  </header>;
}
