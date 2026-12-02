'use client';

import { useState } from 'react';
import { localizedSchoolName, preferredLocale } from '@wasl/shared';
import { Breadcrumbs, Button, Feedback, Icon, PageHeader, SelectField, Surface, TextField } from '@/components/design-system';
import { client, useApiSession } from '@/components/connected/session';
import { word } from '@/lib/connected/catalog';
import { LanguageOptions } from './school-profile';
import { MutationError, useMutation, usePlatformLanguage } from './state';

export function PlatformAccount() {
  const { t, locale } = usePlatformLanguage();
  const session = useApiSession();
  const { run, busy, error } = useMutation();
  const [nameError, setNameError] = useState(false);
  if (!session.user) return null;
  const user = session.user;
  return <>
    <Breadcrumbs label={t('breadcrumbs')} items={[{ title: t('overview'), href: '/admin' }, { title: t('account') }]} />
    <PageHeader title={t('account')} description={t('profileDescription')} actions={<Button variant="secondary" onClick={() => void session.logout()} disabled={session.busy}><Icon name="logout" />{t('logout')}</Button>} />
    <div className="platform-stack platform-editor">
    <Surface title={t('profile')}>
      <div className="ds-surface-body">
        <div className="platform-account-summary"><span className="platform-avatar" aria-hidden="true">{Array.from(user.fullName.trim())[0]?.toLocaleUpperCase() ?? 'و'}</span>
          <div><strong><bdi>{user.fullName}</bdi></strong><small>{t('role')}</small></div>
        </div>
        <form key={`${user.id}:${user.fullName}:${user.preferredLanguage}`} className="platform-form" noValidate aria-busy={busy} onSubmit={async event => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          const fullName = String(data.get('fullName') ?? '').trim();
          if (!fullName || fullName.length > 200) {
            setNameError(true);
            form.querySelector<HTMLInputElement>('input[name="fullName"]')?.focus();
            return;
          }
          const preferredLanguage = preferredLocale(String(data.get('preferredLanguage'))) ?? user.preferredLanguage;
          const updated = await run(() => client.updateProfile({ fullName, preferredLanguage }), 'accountSaved');
          if (updated) {
            if (updated.preferredLanguage !== user.preferredLanguage) session.setLocale(updated.preferredLanguage);
            await session.refresh();
          }
        }}>
          <MutationError error={error} />
          <TextField name="fullName" label={t('fullName')} required maxLength={200} defaultValue={user.fullName} autoComplete="name" dir="auto"
            disabled={busy} error={nameError ? t('nameRequired') : undefined} onChange={() => setNameError(false)} />
          <TextField label={t('email')} type="email" readOnly value={user.email} dir="ltr" hint={t('profileEmailHelp')} />
          <SelectField name="preferredLanguage" label={t('preferredLanguage')} defaultValue={user.preferredLanguage} hint={t('preferredLanguageHint')} disabled={busy}><LanguageOptions /></SelectField>
          <div className="ds-actions platform-form-actions"><Button variant="primary" type="submit" disabled={busy}>{t(busy ? 'saving' : 'save')}</Button></div>
        </form>
      </div>
    </Surface>
    {user.memberships.length > 1 && <Surface title={t('workspace')}>
      <div className="ds-surface-body">
        {session.error && <Feedback tone="danger">{t('workspaceUnavailable')}</Feedback>}
        <form className="platform-form" onSubmit={event => {
          event.preventDefault();
          const choice = Number(new FormData(event.currentTarget).get('membership'));
          const membership = user.memberships[choice];
          if (membership) void session.switchContext(membership.schoolId, membership.role);
        }}>
          <SelectField label={t('accessRole')} name="membership" defaultValue={user.memberships.findIndex(member =>
            member.role === user.activeRole && member.schoolId === user.activeSchoolId)} disabled={session.busy}>
            {user.memberships.map((membership, index) => <option key={`${membership.schoolId}:${membership.role}`} value={index}>
              {membership.schoolName ? localizedSchoolName({ name: membership.schoolName, nameAr: membership.schoolNameAr }, locale) : t('platform')} · {word(membership.role, locale === 'ar')}
            </option>)}
          </SelectField>
          <div className="ds-actions"><Button type="submit" disabled={session.busy}>{t('switchWorkspace')}</Button></div>
        </form>
      </div>
    </Surface>}
    </div>
  </>;
}
