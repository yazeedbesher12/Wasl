
'use client';

import { useState, type ReactNode } from 'react';
import { localizedSchoolName, preferredLocale } from '@wasl/shared';
import { ActionGroup, Button, Feedback, Icon, SelectField, Surface, TextField } from '@/components/design-system';
import { client, useApiSession } from '@/components/connected/session';
import { ScreenHeader } from './records';
import { LanguageOptions } from './shell';
import { MutationError, useSchoolLanguage, useSchoolMutation } from './state';

export function Account({ header, frameClass = 'school-stack school-editor', formClass = 'school-form' }: {
  header?: (actions: ReactNode) => ReactNode;
  frameClass?: string;
  formClass?: string;
} = {}) {
  const { t, locale } = useSchoolLanguage();
  const session = useApiSession();
  const mutation = useSchoolMutation();
  const [invalid, setInvalid] = useState(false);
  const user = session.user;
  if (!user) return null;
  const current = user.memberships.findIndex(member => member.role === user.activeRole && member.schoolId === user.activeSchoolId);
  const signOut = <Button disabled={session.busy} onClick={() => void session.logout()}><Icon name="logout" />{t('logout')}</Button>;
  return <>
    {header ? header(signOut) : <ScreenHeader area="profile" title={t('profile')} description={t('profileHelp')} actions={signOut} />}
    <div className={frameClass}>
      <Surface title={t('details')}>
        <div className="ds-surface-body">
          <MutationError error={mutation.error} />
          <form key={user.id + user.fullName + user.preferredLanguage} className={formClass} noValidate aria-busy={mutation.busy} onSubmit={async event => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            const fullName = String(data.get('fullName') ?? '').trim();
            if (!fullName || fullName.length > 200) {
              setInvalid(true);
              form.querySelector<HTMLInputElement>('[name=fullName]')?.focus();
              return;
            }
            const preferredLanguage = preferredLocale(String(data.get('preferredLanguage'))) ?? user.preferredLanguage;
            const saved = await mutation.run(() => client.updateProfile({ fullName, preferredLanguage }));
            if (saved) {
              if (saved.preferredLanguage !== user.preferredLanguage) session.setLocale(saved.preferredLanguage);
              await session.refresh();
            }
          }}>
            <TextField name="fullName" label={t('fullName') + ' *'} defaultValue={user.fullName} required maxLength={200} dir="auto"
              autoComplete="name" error={invalid ? t('required') : undefined} disabled={mutation.busy} onChange={() => setInvalid(false)} />
            <TextField label={t('email')} type="email" readOnly value={user.email} dir="ltr" />
            <SelectField name="preferredLanguage" label={t('preferredLanguage')} defaultValue={user.preferredLanguage} disabled={mutation.busy}><LanguageOptions /></SelectField>
            <ActionGroup><Button variant="primary" type="submit" disabled={mutation.busy}>{t(mutation.busy ? 'saving' : 'save')}</Button>
              <Button type="reset" disabled={mutation.busy} onClick={() => { setInvalid(false); mutation.clear(); }}>{t('cancel')}</Button></ActionGroup>
          </form>
        </div>
      </Surface>
      <Surface title={t('workspace')} description={t('switchHelp')}>
        <div className="ds-surface-body">
          {session.error && <Feedback tone="danger">{t('serviceUnavailable')}</Feedback>}
          <form className={formClass} key={current} onSubmit={event => {
            event.preventDefault();
            const choice = user.memberships[Number(new FormData(event.currentTarget).get('workspace'))];
            if (choice && (choice.role !== user.activeRole || choice.schoolId !== user.activeSchoolId)) void session.switchContext(choice.schoolId, choice.role);
          }}>
            <SelectField name="workspace" label={t('workspace')} defaultValue={current} disabled={session.busy}>
              {user.memberships.map((member,index) =>
                <option key={member.id} value={index}>{member.schoolName
                  ? localizedSchoolName({ name:member.schoolName, nameAr:member.schoolNameAr },locale)
                  : t('platform')} · {t(member.role)}</option>)}
            </SelectField>
            {user.memberships.length > 1 && <ActionGroup><Button type="submit" disabled={session.busy}>{t('switch')}</Button></ActionGroup>}
          </form>
        </div>
      </Surface>
    </div>
  </>;
}
