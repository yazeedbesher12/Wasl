
'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { GRADE_LEVEL_MIN, GRADE_LEVEL_MAX } from '@wasl/shared';
import { ActionGroup, ActionLink, Button, Dialog, EmptyState, Feedback, SelectField, Surface, TextAreaField, TextField } from '@/components/design-system';
import { all, api } from '@/lib/connected/http';
import type { Field, Row } from '@/lib/connected/catalog';
import { idPattern, recordHref } from './data';
import { academicFields, href, isDirectory, label, referenceKeys, references, resource, roles, type Refs } from './model';
import { MutationError, RequestState, useSchoolLanguage, useSchoolLoad, useSchoolMutation } from './state';
import { ScreenHeader, Value } from './records';

const limits: Record<string, number> = { name: 200, nameAr: 200, nameEn: 200, fullName: 200, email: 254, password: 72, code: 100, title: 300, body: 20000 };
const eligibleRoles = { teachers: 'TEACHER', students: 'STUDENT', parents: 'PARENT' } as const;
const dateFields = ['startDate','endDate'];
const fixedKeys = new Set(['academicYearId','gradeId','sectionId','subjectId','studentId','parentId','sectionSubjectId']);
function inputFields(area: string, editing: boolean, role: string) {
  return academicFields(area).filter(field => (!editing || !field.createOnly) && (field.key !== 'role' || !role));
}

async function editorData(area: string, id: string | undefined) {
  const fields = academicFields(area);
  const keys = referenceKeys(fields.map(field => field.key));
  const peopleSources = [...new Set(fields.map(field => field.source).filter((source): source is keyof typeof eligibleRoles =>
    source === 'teachers' || source === 'students' || source === 'parents'))];
  const [row, refs, active] = await Promise.all([
    id ? api<Row>(resource(area).path + '/' + id) : Promise.resolve(undefined),
    references(keys),
    Promise.all(peopleSources.map(async source => [source, new Set((await all<Row>('memberships?role=' + eligibleRoles[source] + '&active=true&sort=id')).map(row => String(row.userId)))] as const)),
  ]);
  return { row, refs, eligible: Object.fromEntries(active) };
}

const entities: Record<string, readonly [string, string, string, string]> = {
  teachers: ['Add teacher','إضافة معلّم','Edit teacher','تعديل المعلّم'],
  students: ['Add student','إضافة طالب','Edit student','تعديل الطالب'],
  parents: ['Add parent','إضافة ولي أمر','Edit parent','تعديل ولي الأمر'],
  users: ['Create account','إنشاء حساب','Edit account','تعديل الحساب'],
  memberships: ['Grant school access','منح صلاحية الوصول للمدرسة','',''],
  years: ['Add academic year','إضافة سنة دراسية','Edit academic year','تعديل السنة الدراسية'],
  semesters: ['Add semester','إضافة فصل دراسي','Edit semester','تعديل الفصل الدراسي'],
  grades: ['Add grade','إضافة صف دراسي','Edit grade','تعديل الصف الدراسي'],
  sections: ['Add section','إضافة شعبة','Edit section','تعديل الشعبة'],
  subjects: ['Add subject','إضافة مادة دراسية','Edit subject','تعديل المادة الدراسية'],
  assignments: ['Add teaching assignment','إضافة إسناد تدريس','Edit teaching assignment','تعديل إسناد التدريس'],
  enrollments: ['Enroll student','تسجيل طالب','Edit enrollment','تعديل التسجيل'],
  links: ['Link parent to student','ربط ولي أمر بطالب','',''],
  announcements: ['Create announcement','إنشاء إعلان','Edit announcement','تعديل الإعلان'],
};

export function Editor({ area, id, query, back }: { area: string; id?: string; query: string; back: string }) {
  const { locale, t } = useSchoolLanguage();
  const params = new URLSearchParams(query);
  const preloadRole = params.get('role') ?? '';
  const role = isDirectory(area) ? roles[area] : area === 'memberships' && resource(area).fields.find(f => f.key === 'role')?.options?.includes(preloadRole) ? preloadRole : '';
  const read = useCallback(() => editorData(area, id), [area, id]);
  const load = useSchoolLoad(read);
  const title = entities[area][(id ? 2 : 0) + (locale === 'ar' ? 1 : 0)];
  return <>
    <ScreenHeader area={area} title={title} back={back} description={area === 'memberships' ? t('grantHelp') :
      ['teachers','students','parents','users'].includes(area) ? t('createAccountHelp') : undefined} />
    <Surface className="school-editor">
      {!load.data ? <RequestState error={load.error} retry={load.retry} /> :
        id && area === 'announcements' && load.data.row?.status !== 'DRAFT' ? <EmptyState title={t('recordUnavailable')} actions={<ActionLink href={back}>{t('back')}</ActionLink>} /> :
        <EditorFields key={area + (id ?? ':new') + query} area={area} record={load.data.row} refs={load.data.refs} eligible={load.data.eligible} params={params} role={role} back={back} />}
    </Surface>
  </>;
}

function EditorFields({ area, record, refs, eligible, params, role, back }: {
  area: string; record?: Row; refs: Refs; eligible: Record<string, Set<string>>; params: URLSearchParams; role: string; back: string;
}) {
  const { locale, t, date } = useSchoolLanguage();
  const router = useRouter();
  const mutation = useSchoolMutation();
  const fields = inputFields(area, !!record, role);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map(field => {
    const initial = params.get(field.key);
    const prefilled = field.source && initial && idPattern.test(initial) && refs[field.source]?.has(initial) ? initial
      : area === 'memberships' && field.key === 'email' ? initial?.slice(0,254) : undefined;
    return [field.key, String(record?.[field.key] ?? prefilled ?? field.options?.[0] ?? '')];
  })));
  const [errors, setErrors] = useState<Record<string,string>>({});
  const [dirty, setDirty] = useState(false);
  const [confirm, setConfirm] = useState<Record<string,unknown>>();
  const [discard, setDiscard] = useState<string>();
  useEffect(() => {
    if (!dirty) return;
    const exit = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const intercept = (event: MouseEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const anchor = (event.target as HTMLElement)?.closest('a[href]');
      if (anchor instanceof HTMLAnchorElement && anchor.origin === location.origin && anchor.pathname !== location.pathname) {
        event.preventDefault();
        event.stopPropagation();
        setDiscard(anchor.pathname + anchor.search + anchor.hash);
      }
    };
    window.addEventListener('beforeunload', exit);
    document.addEventListener('click', intercept, true);
    return () => { window.removeEventListener('beforeunload', exit); document.removeEventListener('click', intercept, true); };
  }, [dirty]);
  const setValue = (key: string, value: string) => {
    setDirty(true);
    setValues(current => ({ ...current, [key]: value }));
    setErrors(current => ({ ...current, [key]: '' }));
  };
  const selectedYear = refs.years?.get(values.academicYearId || String(record?.academicYearId ?? ''));
  const fieldsMap = Object.fromEntries(fields.map(field => [field.key,field]));
  const options = (field: Field) => {
    const entries = [...(refs[field.source!]?.values() ?? [])];
    return entries.filter(row => {
      if (row.id === String(record?.[field.key] ?? '')) return true;
      if (field.source === 'years' && row.archived) return false;
      if (field.source === 'sections' && refs.years?.get(String(row.academicYearId))?.archived) return false;
      if (field.source === 'assignments') {
        const section = refs.sections?.get(String(row.sectionId));
        if (section && refs.years?.get(String(section.academicYearId))?.archived) return false;
      }
      return !eligible[field.source!] || (row.active !== false && eligible[field.source!].has(row.id));
    });
  };
  async function save(payload: Record<string,unknown>) {
    const path = resource(area).path + (record ? '/' + record.id : '');
    const result = await mutation.run(() => api<Row & { user?: Row }>(path,record ? 'PATCH' : 'POST',payload), record ? 'saved' : 'savedCreate');
    if (result) {
      setDirty(false);
      setConfirm(undefined);
      router.push(recordHref(area, result.user?.id ?? result.id, back));
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.busy) return;
    const issues: Record<string,string> = {};
    const payload: Record<string,unknown> = role ? { role } : {};
    for (const field of fields) {
      const raw = values[field.key] ?? '';
      const value = field.type === 'password' ? raw : raw.trim();
      if (!value && !field.optional) issues[field.key] = t('required');
      else if (field.source && value && !options(field).some(row => row.id === value)) issues[field.key] = t('unavailableRelation');
      else if (field.type === 'email' && !(event.currentTarget.elements.namedItem(field.key) as HTMLInputElement).validity.valid) issues[field.key] = t('emailError');
      else if (field.type === 'password' && ([...value].length < 12 || new TextEncoder().encode(value).length > 72)) issues[field.key] = t('passwordError');
      else if (value.length > (limits[field.key] ?? Infinity)) issues[field.key] = t('lengthError');
      else if (area === 'grades' && field.key === 'level' && (!Number.isInteger(Number(value)) || Number(value) < GRADE_LEVEL_MIN || Number(value) > GRADE_LEVEL_MAX)) issues[field.key] = t('gradeLevelInvalid');
      else if (field.type === 'number' && (!Number.isInteger(Number(value)) || Number(value) < -2147483648 || Number(value) > 2147483647)) issues[field.key] = t('invalidInput');
      if (field.optional && !value) payload[field.key] = null;
      else payload[field.key] = field.type === 'number' ? Number(value) : value;
    }
    if (fieldsMap.startDate && values.startDate && values.endDate) {
      if (values.startDate > values.endDate) issues.endDate = t('startAfterEnd');
      if (selectedYear && (values.startDate < String(selectedYear.startDate) || values.endDate > String(selectedYear.endDate))) {
        if (values.startDate < String(selectedYear.startDate)) issues.startDate = t('semesterDates');
        if (values.endDate > String(selectedYear.endDate)) issues.endDate = t('semesterDates');
      }
    }
    if (Object.keys(issues).length) {
      setErrors(issues);
      const form = event.currentTarget;
      requestAnimationFrame(() => (form.elements.namedItem(Object.keys(issues)[0]) as HTMLElement)?.focus());
      return;
    }
    setErrors({});
    if (record && area === 'enrollments' && values.status !== record.status) setConfirm(payload);
    else void save(payload);
  }
  const immutable = record ? academicFields(area).filter(field => field.createOnly && fixedKeys.has(field.key)) : [];
  return <div className="ds-surface-body school-stack">
    <MutationError error={mutation.error} />
    {!!mutation.error && area !== 'memberships' && resource(area).key === 'users' &&
      String((mutation.error as { body?: { message?: unknown } }).body?.message).includes('Identity already exists') &&
      <Link className="school-inline-link" href={href('memberships','/new',new URLSearchParams({ from: back, role: role || values.role, email: values.email }))}>{t('grant')}</Link>}
    {role && <p className="school-caption">{t('role')} · {t(role)}</p>}
    {!!immutable.length && <dl className="school-details">{immutable.map(field => <div key={field.key}><dt>{t(field.key === 'sectionSubjectId' ? 'audience' : field.key)}</dt><dd><Value row={record!} field={field.key} area={area} refs={refs} /></dd></div>)}</dl>}
    {area === 'enrollments' && <Feedback>{t('transferHelp')}</Feedback>}
    <form noValidate aria-busy={mutation.busy} onSubmit={submit} className="school-form">
      <fieldset disabled={mutation.busy} className="school-stack">
        {fields.map(field => {
          const key = field.key;
          const name = key === 'sectionSubjectId' ? t('audience') : t(key);
          const labelText = field.optional ? name + ' (' + t('optional') + ')' : name + ' *';
          let hint = key === 'password' ? t('passwordHelp') : key === 'level' ? t('levelHelp') : key === 'sectionSubjectId' ? t('audienceHelp') : undefined;
          if (dateFields.includes(key)) hint = selectedYear
            ? t('semesterDates') + ' ' + date(String(selectedYear.startDate)) + ' – ' + date(String(selectedYear.endDate))
            : area === 'semesters' ? t('semesterDates') : t('dateHelp');
          const props = { name: key, label: labelText, hint, error: errors[key], required: !field.optional,
            value: values[key],
            onChange: (event: { currentTarget: { value: string } }) => setValue(key, event.currentTarget.value),
          };
          if (field.source || field.options) return <SelectField key={key} {...props}>
            {field.source && <option value="">{key === 'sectionSubjectId' ? t('wholeSchool') : key === 'teacherId' ? t('teacherNone') : t('choose')}</option>}
            {field.source && options(field).map(row => <option key={row.id} value={row.id}>{label(row, field.source!, refs, locale)}</option>)}
            {field.options?.map(option => <option key={option} value={option}>{t(option === 'ar' ? 'arabic' : option === 'en' ? 'english' : option)}</option>)}
          </SelectField>;
          const placeholder = key === 'email' ? 'name@example.org' : field.type === 'date' || field.type === 'password' ? undefined : name;
          if (field.type === 'textarea') return <TextAreaField key={key} {...props} maxLength={limits[key]} dir="auto" rows={6} placeholder={placeholder} />;
          return <TextField key={key} {...props} type={field.type} maxLength={limits[key]} minLength={field.type === 'password' ? 12 : undefined} placeholder={placeholder}
            min={area === 'grades' && key === 'level' ? GRADE_LEVEL_MIN : undefined}
            max={area === 'grades' && key === 'level' ? GRADE_LEVEL_MAX : undefined}
            step={area === 'grades' && key === 'level' ? 1 : undefined}
            autoComplete={field.type === 'password' ? 'new-password' : field.type === 'email' ? 'email' : key === 'fullName' ? 'name' : undefined}
            dir={['email','code','nameEn','password','startDate','endDate'].includes(key) ? 'ltr' : 'auto'} />;
        })}
      </fieldset>
      <ActionGroup><Button variant="primary" type="submit" disabled={mutation.busy}>{t(mutation.busy ? 'saving' : 'save')}</Button>
        <ActionLink href={record ? recordHref(area,record.id,back) : back}>{t('cancel')}</ActionLink></ActionGroup>
    </form>
    {confirm && <Dialog title={t('confirmEnrollment')} closeLabel={t('close')} busy={mutation.busy} onClose={() => setConfirm(undefined)}>
      <MutationError error={mutation.error} /><p>{t('confirmEnrollmentHelp')} <strong>{t(values.status)}</strong></p>
      <ActionGroup><Button disabled={mutation.busy} onClick={() => setConfirm(undefined)}>{t('cancel')}</Button>
        <Button variant="primary" disabled={mutation.busy} onClick={() => void save(confirm)}>{t(mutation.busy ? 'saving' : 'save')}</Button></ActionGroup>
    </Dialog>}
    {discard && <Dialog title={t('unsaved')} closeLabel={t('close')} onClose={() => setDiscard(undefined)}>
      <p>{t('unsavedHelp')}</p><ActionGroup><Button onClick={() => setDiscard(undefined)}>{t('cancel')}</Button>
      <Button variant="danger" onClick={() => { setDirty(false); router.push(discard); }}>{t('discard')}</Button></ActionGroup>
    </Dialog>}
  </div>;
}
