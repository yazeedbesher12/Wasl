'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_LOCALE, isArabicSchoolName, preferredLocale, schoolEnglishName, type SchoolSummaryDto, type SchoolUpdate, type UserDto } from '@wasl/shared';
import { ActionLink, Breadcrumbs, Button, ClampedText, Feedback, Icon, Metric, PageHeader, SelectField, Surface, TextField } from '@/components/design-system';
import { client, useApiSession } from '@/components/connected/session';
import { corruptArabic, displaySchoolName, schoolPath, type CopyKey } from '@/lib/platform/copy';
import { SchoolActions, SchoolStatus } from './schools';
import { MutationError, RequestState, useLoad, useMutation, usePlatformLanguage } from './state';

export function LanguageOptions() {
  const { t } = usePlatformLanguage();
  return <><option value="ar">{t('arabic')}</option><option value="en">{t('english')}</option></>;
}
function SchoolTrail({ directory, school, editing = false }: { directory: string; school?: SchoolSummaryDto; editing?: boolean }) {
  const { t, locale } = usePlatformLanguage();
  const name = school ? <ClampedText text={displaySchoolName(school, locale)} lines={1} /> : t('create');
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
  const [invalid, setInvalid] = useState<{ field: 'email' | 'fullName' | 'password'; message: CopyKey }>();
  const { run, busy, error, clear } = useMutation();
  return <Surface title={t('schoolAdministrators')} description={t('assignDescription')}>
    <div className="ds-surface-body">
      {!school.active ? <Feedback tone="warning">{t('assignInactive')}</Feedback> : <>
        {assigned && <Feedback tone="success">{t('assigned')} <bdi>{assigned.fullName}</bdi> (<bdi dir="ltr">{assigned.email}</bdi>)</Feedback>}
        <form className="platform-form" noValidate aria-busy={busy} onSubmit={async event => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = new FormData(form);
          const email = String(values.get('email') ?? '').trim();
          const fullName = String(values.get('fullName') ?? '').trim();
          const password = String(values.get('password') ?? '');
          const emailInput = form.querySelector<HTMLInputElement>('[name="email"]');
          const reject = (field: 'email' | 'fullName' | 'password', message: CopyKey) => {
            setInvalid({ field, message });
            form.querySelector<HTMLInputElement>(`[name="${field}"]`)?.focus();
          };
          if (!email || emailInput?.validity.typeMismatch || email.length > 254) {
            reject('email', 'emailInvalid');
            return;
          }
          if (create && (!fullName || fullName.length > 200)) { reject('fullName', 'nameRequired'); return; }
          if (create && Array.from(password).length < 12) { reject('password', 'passwordMin'); return; }
          if (create && new TextEncoder().encode(password).length > 72) { reject('password', 'passwordLong'); return; }
          setInvalid(undefined);
          setAssigned(undefined);
          const result = await run(() => client.provisionSchoolAdministrator(school.id, create ? {
            email, password, fullName,
            preferredLanguage: preferredLocale(String(values.get('preferredLanguage'))) ?? DEFAULT_LOCALE,
          } : { email }), 'assigned');
          if (result) {
            setAssigned(result.user);
            form.reset();
            if (result.user.id === user?.id) void refresh();
          }
        }}>
          <MutationError error={error} />
          <SelectField label={t('accountType')} value={create ? 'new' : 'existing'} disabled={busy} onChange={event => {
            setCreate(event.target.value === 'new'); setInvalid(undefined); clear();
          }}>
            <option value="existing">{t('existingAccount')}</option><option value="new">{t('newAccount')}</option>
          </SelectField>
          <TextField label={t('email')} name="email" type="email" autoComplete="off" dir="ltr" required maxLength={254} placeholder="name@example.org" disabled={busy}
            error={invalid?.field === 'email' ? t(invalid.message) : undefined} onChange={() => { if (invalid?.field === 'email') setInvalid(undefined); }} />
          {create && <>
            <TextField label={t('fullName')} name="fullName" required maxLength={200} dir="auto" placeholder={t('fullNamePlaceholder')} disabled={busy}
              error={invalid?.field === 'fullName' ? t(invalid.message) : undefined} onChange={() => { if (invalid?.field === 'fullName') setInvalid(undefined); }} />
            <TextField label={t('password')} name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" disabled={busy}
              hint={t('passwordHint')} error={invalid?.field === 'password' ? t(invalid.message) : undefined} onChange={() => { if (invalid?.field === 'password') setInvalid(undefined); }} />
            <SelectField label={t('preferredLanguage')} name="preferredLanguage" defaultValue={DEFAULT_LOCALE} disabled={busy}><LanguageOptions /></SelectField>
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
  const english = school.nameEn === undefined ? schoolEnglishName(school.name, school.nameAr) : school.nameEn;
  const arabicName = <div key="ar"><dt>{t('nameAr')}</dt><dd>{invalidArabic ? '—' : <bdi>{school.nameAr || t('missing')}</bdi>}</dd></div>;
  const englishName = <div key="en"><dt>{t('name')}</dt><dd><bdi>{english || t('missing')}</bdi></dd></div>;
  return <>
    <SchoolTrail school={school} directory={directory} />
    <BackLink href={directory} />
    <PageHeader title={<ClampedText text={displaySchoolName(school, locale)} />}
      description={<><SchoolStatus active={school.active} /> <a className="platform-full-name" href="#school-information">{t('fullSchoolName')}</a></>}
      actions={<SchoolActions school={school} directory={directory} onChange={() => setVersion(value => value + 1)} />} />
    <div className="platform-detail-grid">
      <div className="platform-stack">
        <Surface title={t('schoolProfile')} id="school-information">
          <div className="ds-surface-body">
            {invalidArabic && <Feedback tone="warning">{t('corrupted')}</Feedback>}
            <dl className="platform-details">
              {locale === 'ar' ? [arabicName, englishName] : [englishName, arabicName]}
              <div><dt>{t('schoolLanguage')}</dt><dd>{t(school.locale === 'ar' ? 'arabic' : 'english')}</dd></div>
              <div><dt>{t('dateAdded')}</dt><dd><time dateTime={school.createdAt}>{date(school.createdAt)}</time></dd></div>
              <div><dt>{t('schoolId')}</dt><dd><bdi className="platform-id" dir="ltr">{school.id}</bdi></dd></div>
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
  const { t, locale } = usePlatformLanguage();
  const router = useRouter();
  const { run, busy, error } = useMutation();
  const [submitted, setSubmitted] = useState(false);
  const saving = busy || submitted;
  const [invalidName, setInvalidName] = useState<'nameAr' | 'nameEn'>();
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const back = school ? schoolPath(school.id, directory) : directory;
  const initialEnglish = school && (school.nameEn === undefined ? schoolEnglishName(school.name, school.nameAr) : school.nameEn);
  const arabicInput = <TextField key="ar" label={t('nameAr')} name="nameAr" required minLength={2} maxLength={200} lang="ar" dir="rtl" defaultValue={school?.nameAr ?? ''}
    hint={t('nameArHint')} placeholder={t('nameArPlaceholder')} disabled={saving} error={invalidName === 'nameAr' ? t('arabicNameRequired') : undefined}
    onChange={() => { if (invalidName === 'nameAr') setInvalidName(undefined); }} />;
  const englishInput = <TextField key="en" label={t('name')} name="nameEn" minLength={2} maxLength={200} lang="en" dir="ltr" defaultValue={initialEnglish ?? ''}
    hint={t('nameHint')} placeholder={t('namePlaceholder')} disabled={saving} error={invalidName === 'nameEn' ? t('englishNameLength') : undefined}
    onChange={() => { if (invalidName === 'nameEn') setInvalidName(undefined); }} />;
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
          const rawArabic = String(values.get('nameAr') ?? '');
          const nameAr = rawArabic.trim();
          const nameEn = String(values.get('nameEn') ?? '').trim() || null;
          const arabicChanged = rawArabic !== school?.nameAr;
          if ((!school || arabicChanged || !nameAr) && !isArabicSchoolName(nameAr)) {
            setInvalidName('nameAr');
            form.querySelector<HTMLInputElement>('[name="nameAr"]')?.focus();
            return;
          }
          if (nameEn && (nameEn.length < 2 || nameEn.length > 200)) {
            setInvalidName('nameEn');
            form.querySelector<HTMLInputElement>('[name="nameEn"]')?.focus();
            return;
          }
          const schoolLocale = preferredLocale(String(values.get('locale'))) ?? DEFAULT_LOCALE;
          const changes: SchoolUpdate = { locale: schoolLocale };
          if (arabicChanged) changes.nameAr = nameAr;
          if (nameEn !== (initialEnglish ?? null)) changes.nameEn = nameEn;
          const saved = await run(() => school
            ? client.updateSchool(school.id, changes)
            : client.createSchool({ nameAr, nameEn, locale: schoolLocale }), school ? 'schoolSaved' : 'schoolCreated');
          if (saved) { setSubmitted(true); setDirty(false); router.replace(schoolPath(saved.id, directory)); }
        }}>
          <MutationError error={error} />
          {locale === 'ar' ? [arabicInput, englishInput] : [englishInput, arabicInput]}
          <SelectField label={t('schoolLanguage')} name="locale" defaultValue={school?.locale ?? DEFAULT_LOCALE} hint={t('schoolLanguageHint')} disabled={saving}><LanguageOptions /></SelectField>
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
