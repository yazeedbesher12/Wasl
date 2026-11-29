'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { Locale, SchoolSummaryDto, UserDto } from '@wasl/shared';
import { ActionLink, Breadcrumbs, Button, Feedback, Icon, Metric, PageHeader, SelectField, Surface, TextField } from '@/components/design-system';
import { client, useApiSession } from '@/components/connected/session';
import { corruptArabic, displaySchoolName, schoolPath } from '@/lib/platform/copy';
import { SchoolActions, SchoolStatus } from './schools';
import { MutationError, RequestState, useLoad, useMutation, usePlatformLanguage } from './state';

export function LanguageOptions() {
  const { t } = usePlatformLanguage();
  return <><option value="en">{t('english')}</option><option value="ar">{t('arabic')}</option></>;
}
function SchoolTrail({ directory, school, editing = false }: { directory: string; school?: SchoolSummaryDto; editing?: boolean }) {
  const { t, locale } = usePlatformLanguage();
  const name = school ? <bdi>{displaySchoolName(school, locale)}</bdi> : t('create');
  return <Breadcrumbs label={t('breadcrumbs')} items={[
    { title: t('overview'), href: '/admin' }, { title: t('schools'), href: directory },
    { title: name, href: editing && school ? schoolPath(school.id, directory) : undefined },
    ...(editing ? [{ title: t('editSchool') }] : []),
  ]} />;
}
function BackLink({ href, detail = false }: { href: string; detail?: boolean }) {
  const { t } = usePlatformLanguage();
  return <ActionLink className="platform-back" variant="quiet" href={href}><Icon name="back" />{t(detail ? 'backToSchool' : 'back')}</ActionLink>;
}

function AdministratorForm({ school }: { school: SchoolSummaryDto }) {
  const { t } = usePlatformLanguage();
  const { user, refresh } = useApiSession();
  const [create, setCreate] = useState(false);
  const [assigned, setAssigned] = useState<UserDto>();
  const [passwordError, setPasswordError] = useState(false);
  const { run, busy, error, clear } = useMutation();
  return <Surface title={t('schoolAdministrators')} description={t('assignDescription')}>
    <div className="ds-surface-body">
      {!school.active ? <Feedback tone="warning">{t('assignInactive')}</Feedback> : <>
        {assigned && <Feedback tone="success">{t('assigned')} <bdi>{assigned.fullName} ({assigned.email})</bdi></Feedback>}
        <form className="platform-form" aria-busy={busy} onSubmit={async event => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = new FormData(form);
          const password = String(values.get('password') ?? '');
          if (create && new TextEncoder().encode(password).length > 72) {
            setPasswordError(true);
            form.querySelector<HTMLInputElement>('[name="password"]')?.focus();
            return;
          }
          setAssigned(undefined);
          const email = String(values.get('email') ?? '').trim();
          const result = await run(() => client.provisionSchoolAdministrator(school.id, create ? {
            email, password, fullName: String(values.get('fullName') ?? '').trim(),
            preferredLanguage: values.get('preferredLanguage') === 'ar' ? 'ar' : 'en',
          } : { email }), 'assigned');
          if (result) {
            setAssigned(result.user);
            form.reset();
            if (result.user.id === user?.id) void refresh();
          }
        }}>
          <MutationError error={error} />
          <SelectField label={t('accountType')} value={create ? 'new' : 'existing'} disabled={busy} onChange={event => {
            setCreate(event.target.value === 'new'); setPasswordError(false); clear();
          }}>
            <option value="existing">{t('existingAccount')}</option><option value="new">{t('newAccount')}</option>
          </SelectField>
          <TextField label={t('email')} name="email" type="email" autoComplete="off" dir="ltr" required maxLength={254} placeholder="name@example.org" disabled={busy} />
          {create && <>
            <TextField label={t('fullName')} name="fullName" required pattern=".*\S.*" maxLength={200} dir="auto" disabled={busy} />
            <TextField label={t('password')} name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" disabled={busy}
              hint={t('passwordHint')} error={passwordError ? t('passwordHint') : undefined} onChange={() => setPasswordError(false)} />
            <SelectField label={t('preferredLanguage')} name="preferredLanguage" defaultValue={school.locale} disabled={busy}><LanguageOptions /></SelectField>
          </>}
          <div className="ds-actions"><Button variant="primary" type="submit" disabled={busy}>{t(busy ? 'saving' : 'assign')}</Button></div>
        </form>
      </>}
    </div>
  </Surface>;
}

export function SchoolDetails({ id, directory }: { id: string; directory: string }) {
  const { t, locale, date, number } = usePlatformLanguage();
  const [version, setVersion] = useState(0);
  const read = useCallback(() => client.school(id), [id]);
  const { data: school, error, retry } = useLoad(read, version);
  if (!school) return <><BackLink href={directory} /><Surface><RequestState error={error} retry={retry} /></Surface></>;
  const invalidArabic = corruptArabic(school.nameAr);
  return <>
    <SchoolTrail school={school} directory={directory} />
    <BackLink href={directory} />
    <PageHeader title={<bdi>{displaySchoolName(school, locale)}</bdi>} description={<SchoolStatus active={school.active} />}
      actions={<SchoolActions school={school} directory={directory} onChange={() => setVersion(value => value + 1)} />} />
    <div className="platform-detail-grid">
      <div className="platform-stack">
        <Surface title={t('schoolProfile')}>
          <div className="ds-surface-body">
            {invalidArabic && <Feedback tone="warning">{t('corrupted')}</Feedback>}
            <dl className="platform-details">
              <div><dt>{t('name')}</dt><dd><bdi>{school.name}</bdi></dd></div>
              <div><dt>{t('nameAr')}</dt><dd>{invalidArabic ? '—' : <bdi>{school.nameAr || t('missing')}</bdi>}</dd></div>
              <div><dt>{t('schoolLanguage')}</dt><dd>{t(school.locale === 'ar' ? 'arabic' : 'english')}</dd></div>
              <div><dt>{t('dateAdded')}</dt><dd><time dateTime={school.createdAt}>{date(school.createdAt)}</time></dd></div>
              <div><dt>{t('schoolId')}</dt><dd><bdi className="platform-id">{school.id}</bdi></dd></div>
            </dl>
          </div>
        </Surface>
        <Surface title={t('people')} description={t('peopleDescription')}>
          <div className="ds-surface-body platform-detail-metrics">
            <Metric label={t('teachers')} value={number(school.teacherCount)} icon="users" />
            <Metric label={t('students')} value={number(school.studentCount)} icon="cap" />
          </div>
        </Surface>
      </div>
      <AdministratorForm key={school.id} school={school} />
    </div>
  </>;
}

function Editor({ school, directory }: { school?: SchoolSummaryDto; directory: string }) {
  const { t } = usePlatformLanguage();
  const router = useRouter();
  const { run, busy, error } = useMutation();
  const [submitted, setSubmitted] = useState(false);
  const saving = busy || submitted;
  const [nameError, setNameError] = useState(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const back = school ? schoolPath(school.id, directory) : directory;
  return <>
    <SchoolTrail school={school} editing={Boolean(school)} directory={directory} />
    <BackLink href={back} detail={Boolean(school)} />
    <PageHeader title={t(school ? 'editSchool' : 'create')} description={t(school ? 'editDescription' : 'createDescription')} />
    <Surface title={t('schoolProfile')} className="platform-editor">
      <div className="ds-surface-body">
        {school && corruptArabic(school.nameAr) && <Feedback tone="warning">{t('corrupted')}</Feedback>}
        <form className="platform-form" noValidate aria-busy={saving} onChange={() => setDirty(true)} onSubmit={async event => {
          event.preventDefault();
          if (saving) return;
          const form = event.currentTarget;
          const values = new FormData(form);
          const name = String(values.get('name') ?? '').trim();
          if (name.length < 2) {
            setNameError(true);
            form.querySelector<HTMLInputElement>('[name="name"]')?.focus();
            return;
          }
          const nameAr = String(values.get('nameAr') ?? '').trim() || null;
          const locale: Locale = values.get('locale') === 'ar' ? 'ar' : 'en';
          const data = { name, nameAr, locale };
          const saved = await run(() => school ? client.updateSchool(school.id, data) : client.createSchool(data), school ? 'schoolSaved' : 'schoolCreated');
          if (saved) { setSubmitted(true); setDirty(false); router.replace(schoolPath(saved.id, directory)); }
        }}>
          <MutationError error={error} />
          <TextField label={t('name')} name="name" required minLength={2} maxLength={200} dir="ltr" defaultValue={school?.name ?? ''}
            hint={t('nameHint')} placeholder={t('namePlaceholder')} disabled={saving} error={nameError ? t('nameHint') : undefined} onChange={() => setNameError(false)} />
          <TextField label={t('nameAr')} name="nameAr" maxLength={200} lang="ar" dir="rtl" defaultValue={school?.nameAr ?? ''}
            hint={t('nameArHint')} placeholder={t('nameArPlaceholder')} disabled={saving} />
          <SelectField label={t('schoolLanguage')} name="locale" defaultValue={school?.locale ?? 'ar'} hint={t('schoolLanguageHint')} disabled={saving}><LanguageOptions /></SelectField>
          <div className="ds-actions platform-form-actions"><Button variant="primary" type="submit" disabled={saving}>{t(saving ? 'saving' : 'save')}</Button><ActionLink href={back}>{t('cancel')}</ActionLink></div>
        </form>
      </div>
    </Surface>
  </>;
}

export function NewSchool({ directory }: { directory: string }) {
  return <Editor directory={directory} />;
}
export function EditSchool({ id, directory }: { id: string; directory: string }) {
  const read = useCallback(() => client.school(id), [id]);
  const { data, error, retry } = useLoad(read);
  return data ? <Editor key={id} school={data} directory={directory} /> : <><BackLink href={directory} /><Surface><RequestState error={error} retry={retry} /></Surface></>;
}
