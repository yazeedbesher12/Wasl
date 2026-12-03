
'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { FileDto, QuestionOptionInput } from '@wasl/shared';
import { ActionGroup, ActionLink, Button, Dialog, EmptyState, Feedback, SelectField, Surface, TextAreaField, TextField } from '@/components/design-system';
import { client, useApiSession } from '@/components/connected/session';
import { api } from '@/lib/connected/http';
import type { Field, Row } from '@/lib/connected/catalog';
import { MutationError, RequestState, useSchoolLoad, useSchoolMutation } from '@/components/school/state';
import { fetchDetails, refKeys, refsFor } from './data';
import { asClass, definition, destination, editorTitle, referenceLabel, related, timestamp, wallTime, type Area, type Refs } from './model';
import { TeacherHeader, TeacherValue } from './records';
import { useTeacherCopy } from './shell';
import { DeadlineLoad } from '@/components/support/staff';

const maxFileBytes = 10 * 1024 * 1024;
const headers = '.pdf,.png,.jpg,.jpeg,.txt,.docx,.xlsx,.pptx';
const allowedExtensions = /\.(pdf|png|jpe?g|txt|docx|xlsx|pptx)$/i;
const optionDefaults = (): QuestionOptionInput[] => [{text:'',isCorrect:true},{text:'',isCorrect:false}];
const limit = (area:Area,key:string) => ({ title:300,name:300,text:10000,instructions:20000,url:2048,body:area === 'lessons' ? 100000 : 20000 }[key]);

function assignmentFor(area:Area,row:Row,refs:Refs) {
  const lesson = area === 'resources' ? related(refs,'lessons',row.lessonId) : area === 'lessons' ? row : undefined;
  const unit = lesson ? related(refs,'units',lesson.unitId) : undefined;
  return related(refs,'assignments',row.sectionSubjectId ?? unit?.sectionSubjectId);
}
export function canEdit(area:Area,row:Row,refs:Refs,ownerId:string) {
  if (!definition(area)?.edit?.includes('TEACHER')) return false;
  if (['lessons','assessments','announcements'].includes(area) && row.status !== 'DRAFT') return false;
  if (area === 'announcements' && row.authorId !== ownerId) return false;
  if (area === 'banks' && row.ownerId !== ownerId) return false;
  if (area === 'questions' && related(refs,'banks',row.questionBankId)?.ownerId !== ownerId) return false;
  if (area === 'resources' && related(refs,'lessons',row.lessonId)?.status !== 'DRAFT') return false;
  const assignment = assignmentFor(area,row,refs);
  return !assignment || !asClass(assignment)?.academicYear.archived;
}

function available(area:Area,field:Field,refs:Refs,ownerId:string) {
  const records = refs[field.source ?? ''] ?? [];
  switch (field.source) {
    case 'assignments': return records.filter(row => !asClass(row)?.academicYear.archived);
    case 'units': return records.filter(row => !asClass(related(refs,'assignments',row.sectionSubjectId) ?? row)?.academicYear.archived);
    case 'lessons': return records.filter(row => row.status === 'DRAFT' && !asClass(assignmentFor('lessons',row,refs) ?? row)?.academicYear.archived);
    case 'banks': return area === 'questions' ? records.filter(row => row.ownerId === ownerId) : records;
    default: return records;
  }
}
async function editorData(area:Area,id?:string) {
  return id ? fetchDetails(area,id) : { row:undefined,refs:await refsFor(refKeys(area,true)) };
}
export function TeacherEditor({ area,id,back,query }: { area:Area; id?:string; back:string; query:string }) {
  const { t,locale } = useTeacherCopy();
  const { user } = useApiSession();
  const load = useSchoolLoad(useCallback(() => editorData(area,id),[area,id]));
  const record = load.data?.row;
  return <>
    <TeacherHeader area={area} title={editorTitle(area,locale,!!id)} back={back} />
    <Surface className="teacher-editor">
      {!load.data ? <RequestState error={load.error} retry={load.retry} /> : record && !canEdit(area,record,load.data.refs,user!.id) ?
        <EmptyState title={t('readOnly')} actions={<ActionLink href={destination(area,record.id,back)}>{t('view')}</ActionLink>} /> :
        <EditorForm key={area+':'+(id ?? 'new')+':'+query} area={area} record={record} refs={load.data.refs} ownerId={user!.id} back={back} query={query} />}
    </Surface>
  </>;
}

function EditorForm({ area,record,refs,ownerId,back,query }: { area:Area; record?:Row; refs:Refs; ownerId:string; back:string; query:string }) {
  const { t,locale } = useTeacherCopy();
  const router = useRouter();
  const mutation = useSchoolMutation();
  const config = definition(area);
  const params = new URLSearchParams(query);
  const fields = config.fields.filter(field => !record || !field.createOnly);
  const [values,setValues] = useState<Record<string,string>>(() => Object.fromEntries(fields.map(field => {
    const saved = record?.[field.key];
    if (field.type === 'datetime-local' && typeof saved === 'string') return [field.key,wallTime(saved)];
    const context = params.get(field.key) ?? (field.key === 'questionBankId' ? params.get('bank') : null);
    const eligible = available(area,field,refs,ownerId);
    const selection = eligible.some(row => row.id === context) ? context : eligible.length === 1 ? eligible[0].id : undefined;
    return [field.key,String(saved ?? selection ?? field.options?.[0] ?? (field.type === 'number' ? field.key === 'points' ? '1' : '0' : ''))];
  })));
  const [errors,setErrors] = useState<Record<string,string>>({});
  const [options,setOptions] = useState<QuestionOptionInput[]>(() => (record?.options as QuestionOptionInput[] | undefined)?.map(({text,isCorrect}) => ({text,isCorrect})) ?? optionDefaults());
  const [file,setFile] = useState<File>();
  const uploaded = useRef<{ file:File; lesson:string; dto:FileDto }>(undefined);
  const [dirty,setDirty] = useState(false);
  const [discard,setDiscard] = useState<string>();
  const type = values.type;
  const isFile = area === 'resources' && type === 'FILE';
  const retained = isFile && record?.lessonId === values.lessonId && record?.storageKey;
  const cancel = record ? destination(area,record.id,back) : back;
  useEffect(() => {
    if (!dirty) return;
    const unload = (event:BeforeUnloadEvent) => { event.preventDefault(); };
    const follow = (event:MouseEvent) => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element && event.target.closest('a[href]');
      if (link instanceof HTMLAnchorElement && link.origin === location.origin && link.pathname !== location.pathname) {
        event.preventDefault();
        event.stopPropagation();
        setDiscard(link.pathname+link.search+link.hash);
      }
    };
    window.addEventListener('beforeunload',unload);
    document.addEventListener('click',follow,true);
    return () => {
      window.removeEventListener('beforeunload',unload);
      document.removeEventListener('click',follow,true);
    };
  },[dirty]);
  function setValue(key:string,value:string) {
    if (key === 'type' && area === 'questions') setOptions(optionDefaults());
    setErrors(current => ({...current,[key]:''}));
    setValues(current => ({...current,[key]:value}));
    setDirty(true);
  }
  const questionOptions = type === 'TRUE_FALSE' ? [
    {text:'True',isCorrect:options.find(item => item.text.toLowerCase() === 'true')?.isCorrect ?? options[0]?.isCorrect ?? true},
    {text:'False',isCorrect:options.find(item => item.text.toLowerCase() === 'false')?.isCorrect ?? !(options[0]?.isCorrect ?? true)},
  ] : type === 'SHORT_ANSWER' ? [{text:options[0]?.text ?? '',isCorrect:true}] : type === 'MULTIPLE_CHOICE' ? options : [];
  const required = (field:Field) => !field.optional || (area === 'announcements' && field.key === 'sectionSubjectId') || (area === 'resources' && field.key === 'url' && !isFile);
  const visible = fields.filter(field => !(isFile && field.key === 'url'));
  const unavailable = visible.some(field => field.source && required(field) && !available(area,field,refs,ownerId).length);
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const issues: Record<string,string> = {};
    const payload: Record<string,unknown> = {};
    for (const field of visible) {
      const key = field.key, value = (values[key] ?? '').trim();
      if (field.type === 'checkbox') { payload[key] = values[key] === 'true'; continue; }
      if (!value) {
        if (required(field)) issues[key] = t('required');
        else payload[key] = null;
        continue;
      }
      if (field.type === 'datetime-local') {
        const previous = record?.[key];
        payload[key] = typeof previous === 'string' && wallTime(previous) === value ? previous : timestamp(value);
        if (!payload[key]) issues[key] = t('nonexistentTime');
      } else if (field.type === 'number') {
        const n = Number(value);
        if (key === 'points' ? !Number.isFinite(n) || n < .01 || n > 10000 : !Number.isInteger(n) || n < 0 || n > 2147483647) issues[key] = t('marksInvalid');
        payload[key] = n;
      } else {
        if (field.source && !available(area,field,refs,ownerId).some(row => row.id === value)) issues[key] = t('noContext');
        if ([...value].length > (limit(area,key) ?? Infinity)) issues[key] = t('lengthError');
        if (key === 'url') {
          try { if (new URL(value).protocol !== 'https:') issues[key] = t('httpsOnly'); }
          catch { issues[key] = t('httpsOnly'); }
        }
        payload[key] = value;
      }
    }
    if (payload.opensAt && payload.dueAt && Date.parse(String(payload.opensAt)) >= Date.parse(String(payload.dueAt))) issues.dueAt = t('dateOrder');
    if (isFile && ((!file && !retained) || (file && (!allowedExtensions.test(file.name) || file.size === 0 || file.size > maxFileBytes)))) issues.file = t('fileInvalid');
    if (area === 'questions') {
      const normalized = questionOptions.map(item => item.text.trim().toLocaleLowerCase());
      if (normalized.some(text => !text) || new Set(normalized).size !== normalized.length) issues.options = t('optionError');
      payload.options = questionOptions.map(item => ({text:item.text.trim(),isCorrect:item.isCorrect}));
    }
    setErrors(issues);
    if (Object.keys(issues).length) {
      requestAnimationFrame(() => {
        (form.elements.namedItem(Object.keys(issues)[0]) as HTMLElement | null)?.focus();
      });
      return;
    }
    const result = await mutation.run(async () => {
      if (area === 'resources') {
        payload.url = isFile ? null : payload.url;
        payload.storageKey = null;
        if (isFile) {
          const lesson = String(payload.lessonId);
          if (file) {
            const existing = uploaded.current;
            if (existing?.file === file && existing.lesson === lesson) payload.storageKey = existing.dto.storageKey;
            else {
              const form = new FormData();
              form.set('purpose','LESSON_RESOURCE'); form.set('lessonId',lesson); form.set('file',file);
              const dto = await client.uploadFile(form);
              uploaded.current = {file,lesson,dto};
              payload.storageKey = dto.storageKey;
            }
          } else payload.storageKey = retained;
        }
      }
      const endpoint = area === 'questions' && !record ? 'question-banks/' + payload.questionBankId + '/questions' :
        config.path + (record ? '/' + record.id : '');
      if (area === 'questions') delete payload.questionBankId;
      return api<Row>(endpoint,record ? 'PATCH' : 'POST',payload);
    },record ? 'saved' : 'savedCreate');
    if (result) {
      setDirty(false);
      router.push(destination(area,result.id,params.has('from') ? back : undefined));
    }
  }
  return <div className="ds-surface-body teacher-flow">
    <MutationError error={mutation.error} />
    {unavailable && <Feedback tone="warning">{t(area === 'resources' ? 'draftRequired' : 'contextRequired')}</Feedback>}
    {record && config.fields.some(field => field.createOnly) && <dl className="teacher-fields">
      {config.fields.filter(field => field.createOnly).map(field => <div key={field.key}>
        <dt>{field[locale]}</dt><dd><TeacherValue row={record} field={field.key} refs={refs} /></dd>
      </div>)}
    </dl>}
    <form className="teacher-form" onSubmit={save} noValidate aria-busy={mutation.busy}>
      <fieldset disabled={mutation.busy}>
        {visible.map(field => {
          const key = field.key;
          const label = field[locale] + (required(field) ? ' *' : ' ('+t('optional')+')');
          const props = { name:key,label,required:required(field),value:values[key],error:errors[key],
            onChange:(event:{currentTarget:{value:string}}) => setValue(key,event.currentTarget.value) };
          if (field.source || field.options) return <SelectField key={key} {...props}>
            {field.source && <option value="">{t('choose')}</option>}
            {field.source && available(area,field,refs,ownerId).map(row => <option key={row.id} value={row.id}>{referenceLabel(field.source!,row,refs,locale)}</option>)}
            {field.options?.map(value => <option key={value} value={value}>{t(value)}</option>)}
          </SelectField>;
          if (field.type === 'textarea') return <TextAreaField key={key} {...props} rows={5} maxLength={limit(area,key)} dir="auto" placeholder={field[locale]} />;
          if (field.type === 'checkbox') return <label className="teacher-check" key={key}>
            <input name={key} type="checkbox" checked={values[key] === 'true'} onChange={event => setValue(key,String(event.currentTarget.checked))} />{t('offlineAllowed')}
          </label>;
          return <TextField key={key} {...props} type={field.type ?? 'text'} dir={field.type === 'datetime-local' || key === 'url' ? 'ltr' : 'auto'}
            placeholder={key === 'url' ? 'https://…' : field.type ? undefined : field[locale]} maxLength={limit(area,key)}
            step={key === 'points' ? 'any' : undefined} hint={field.type === 'datetime-local' ? t('scheduledHelp') : undefined} />;
        })}
        {area === 'assessments' && <DeadlineLoad classId={String(values.sectionSubjectId || record?.sectionSubjectId || '')} due={values.dueAt ?? ''} />}
        {isFile && <TextField label={t('file')} name="file" type="file" accept={headers} required={!retained} error={errors.file} hint={t('fileInvalid')}
          onChange={event => { setFile(event.currentTarget.files?.[0]); setDirty(true); }} />}
        {area === 'questions' && !!questionOptions.length && <div className="teacher-flow">
          <h2>{t(type === 'SHORT_ANSWER' ? 'acceptedAnswer' : 'questionOptions')}</h2>
          {errors.options && <Feedback tone="danger">{errors.options}</Feedback>}
          {questionOptions.map((option,index) => <div key={index} className="teacher-assessment-item teacher-flow">
            <TextField label={t('option')+' '+(index+1)} name={index === 0 ? 'options' : undefined} maxLength={1000} dir="auto"
              value={type === 'TRUE_FALSE' ? t(option.text.toLowerCase()) : option.text} readOnly={type === 'TRUE_FALSE'} onChange={event => {
                const text = event.currentTarget.value;
                setOptions(questionOptions.map((item,i) => i === index ? {...item,text} : item));
                setDirty(true);
              }} />
            {type !== 'SHORT_ANSWER' && <label className="teacher-check">
              <input type="radio" name="correct" checked={option.isCorrect} aria-label={t('correct')+' '+(index+1)} onChange={() => {
                setOptions(questionOptions.map((item,i) => ({...item,isCorrect:i === index})));
                setDirty(true);
              }} />{t('correct')}
            </label>}
            {type === 'MULTIPLE_CHOICE' && options.length > 2 && <ActionGroup><Button variant="quiet" onClick={() => {
              const next = options.filter((_,i) => i !== index);
              if (!next.some(item => item.isCorrect)) next[0] = {...next[0],isCorrect:true};
              setOptions(next); setDirty(true);
            }}>{t('remove')}</Button></ActionGroup>}
          </div>)}
          {type === 'MULTIPLE_CHOICE' && options.length < 50 && <ActionGroup><Button onClick={() => {
            setOptions([...options,{text:'',isCorrect:false}]); setDirty(true);
          }}>{t('addOption')}</Button></ActionGroup>}
        </div>}
      </fieldset>
      <ActionGroup><Button type="submit" variant="primary" disabled={mutation.busy || unavailable}>{t(mutation.busy ? 'saving' : 'save')}</Button>
        <ActionLink href={cancel}>{t('cancel')}</ActionLink></ActionGroup>
    </form>
    {discard && <Dialog title={t('unsaved')} closeLabel={t('close')} onClose={() => setDiscard(undefined)}>
      <p>{t('unsavedHelp')}</p><ActionGroup><Button onClick={() => setDiscard(undefined)}>{t('cancel')}</Button>
        <Button variant="danger" onClick={() => {setDirty(false);router.push(discard);}}>{t('discard')}</Button></ActionGroup>
    </Dialog>}
  </div>;
}
