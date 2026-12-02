
import { type AssessmentAuthorDetailDto, type ClassDto, type Locale, type Page, type RosterEntryDto } from '@wasl/shared';
import { all, api } from '@/lib/connected/http';
import type { Row } from '@/lib/connected/catalog';
import { client } from '@/components/connected/session';
import { asClass, columnFields, definition, display, filters, pageSize, path, relationFields, toRow, uuid, type Area, type Refs } from './model';

const sources: Record<string,string> = {
  assignments:'teacher/classes', units:'units', lessons:'lessons', banks:'question-banks', assessments:'assessments',
};
export const listNumber = (query: URLSearchParams) => Math.min(1000000, Math.max(1, Number.parseInt(query.get('page') ?? '1',10) || 1));
export const classRows = async () => (await all<ClassDto>('teacher/classes?sort=id')).map(item => toRow({ ...item.assignment, classInfo:item }));

export async function refsFor(keys: string[]): Promise<Refs> {
  const names = new Set(keys.filter(Boolean));
  if (names.has('subjects')) names.add('assignments');
  const refs: Refs = Object.fromEntries(await Promise.all([...names].filter(key => key in sources).map(async key =>
    [key, key === 'assignments' ? await classRows() : await all<Row>(sources[key] + '?sort=id')])));
  if (names.has('subjects')) refs.subjects = [...new Map(refs.assignments.map(row => {
    const subject = asClass(row)!.subject;
    return [subject.id,toRow(subject)];
  })).values()];
  return refs;
}
export function refKeys(area: Area, editor = false) {
  const fields = definition(area)?.fields ?? [];
  const keys = editor ? fields.flatMap(field => field.source ? [field.source] : []) :
    [...columnFields(area).map(key => relationFields[key]), ...filters(area).map(filter => filter.source ?? '')];
  if (['units','lessons','resources','assessments','announcements'].includes(area)) keys.push('assignments');
  if (['resources','lessons'].includes(area)) keys.push('units');
  if (area === 'questions') keys.push('banks');
  return keys;
}
export function urlFilters(area: Area, input: URLSearchParams, page = 1) {
  const result = new URLSearchParams();
  const search = input.get('search')?.trim().slice(0,200);
  if (search) result.set('search',search);
  for (const filter of filters(area)) {
    const value = input.get(filter.key);
    if (value && (filter.source ? uuid.test(value) : filter.values?.includes(value))) result.set(filter.key,value);
  }
  if (page > 1) result.set('page',String(page));
  return result;
}
export const listPath = (area: Area, input: URLSearchParams, page = 1) => path(area,undefined,undefined,urlFilters(area,input,page));

export async function readList(area: Area, query: URLSearchParams, refs: Refs, ownerId: string, locale: Locale) {
  const page = listNumber(query);
  const selected = urlFilters(area,query);
  const bank = refs.banks?.find(row => row.id === selected.get('bank'))?.id ?? refs.banks?.[0]?.id;
  const assessments = (refs.assessments ?? []).filter(row => row.status !== 'DRAFT');
  const assessment = assessments.find(row => row.id === selected.get('assessment')) ??
    assessments.find(row => row.status === 'GRADING' || row.status === 'CLOSED') ?? assessments[0];
  const search = selected.get('search');
  let route = area === 'classes' ? sources.assignments : definition(area)?.path;
  const effective: Refs = {...refs};
  if (area === 'questions') {
    if (!bank) return { items:[],total:0,page,refs:effective,selected };
    route = 'question-banks/' + bank + '/questions';
    selected.set('bank',bank);
  }
  const grading = area === 'submissions' || area === 'gradebook';
  if (grading) {
    if (!assessment) return { items:[],total:0,page,refs:effective,selected };
    route = 'assessments/' + assessment.id + '/submissions';
    selected.set('assessment',assessment.id);
    effective.students = await rosterRows(String(assessment.sectionSubjectId));
  }
  const apiParams = new URLSearchParams(selected);
  apiParams.delete('page');
  apiParams.delete('bank');
  apiParams.delete('assessment');
  if (apiParams.get('owner') === 'own') apiParams.set('ownerId',ownerId);
  apiParams.delete('owner');
  // The submissions endpoint searches submission IDs. Search named roster
  // entries locally and paginate the authorized result on the same route.
  if (grading && search) {
    apiParams.delete('search');
    const needle = search.toLocaleLowerCase(locale);
    const records = (await all<Row>(route + '?' + apiParams)).filter(row => {
      const student = effective.students.find(person => person.id === row.studentId);
      return student && display(student,locale).toLocaleLowerCase(locale).includes(needle);
    });
    return { items:records.slice((page-1)*pageSize,page*pageSize),total:records.length,page,refs:effective,selected };
  }
  apiParams.set('page',String(page));
  apiParams.set('limit',String(pageSize));
  const response = await api<Page<Row>>(route + '?' + apiParams);
  const items = area === 'classes' ? (response.items as unknown as ClassDto[]).map(item =>
    toRow({ ...item.assignment, classInfo:item })) : response.items;
  return { ...response, items, page, refs:effective, selected };
}

export async function rosterRows(classId: string) {
  const rows = await all<RosterEntryDto>('teacher/classes/' + classId + '/roster?sort=id');
  return rows.map(row => toRow(row.student));
}

export async function fetchDetails(area:Area,id:string) {
  const [row,refs] = await Promise.all([api<Row>(definition(area).path+'/'+id),refsFor([...refKeys(area),...refKeys(area,true)])]);
  return {row,refs};
}

export async function overview() {
  const [classes,assessments,announcements,unread] = await Promise.all([
    classRows(),all<Row>('assessments?sort=id'),all<Row>('announcements?status=PUBLISHED&sort=id'),client.unreadNotificationCount(),
  ]);
  const pending = assessments.filter(row => row.status === 'CLOSED' || row.status === 'GRADING');
  const total = await Promise.all(pending.map(async row => {
    const query = { limit:1, page:1 };
    const [submitted,late] = await Promise.all([
      client.assessmentSubmissions(row.id,{...query,status:'SUBMITTED'}),client.assessmentSubmissions(row.id,{...query,status:'LATE'}),
    ]);
    return { assessment:row, count:submitted.total + late.total };
  }));
  const upcoming = assessments.filter(row => ['OPEN','SCHEDULED'].includes(String(row.status)))
    .sort((a,b) => String(a.dueAt ?? a.opensAt ?? '9999').localeCompare(String(b.dueAt ?? b.opensAt ?? '9999')));
  return { classes,assessments:assessments.length,upcoming:upcoming.slice(0,5),pending:total.filter(item => item.count > 0),
    pendingCount:total.reduce((sum,item) => sum + item.count,0),unread:unread.count,
    announcements:announcements.sort((a,b) => String(b.publishedAt).localeCompare(String(a.publishedAt))).slice(0,5) };
}

export async function notification(id: string) {
  for (let page=1; ; page++) {
    const results = await client.notifications({ page, limit:100, sort:'id' });
    const row = results.items.find(item => item.id === id);
    if (row || page * 100 >= results.total || !results.items.length) return { row };
  }
}

export async function assessmentData(id: string) {
  const item = await client.assessment(id) as AssessmentAuthorDetailDto;
  const count = (status: 'SUBMITTED' | 'LATE' | 'GRADED') => item.status === 'DRAFT'
    ? Promise.resolve(0) : client.assessmentSubmissions(id,{ status,limit:1 }).then(page => page.total);
  const [classes,submitted,late,graded] = await Promise.all([
    classRows(), count('SUBMITTED'), count('LATE'), count('GRADED'),
  ]);
  return { item,classes,pending:submitted+late,graded };
}

export async function download(storageKey: string) {
  const file = await client.resolveFile(storageKey);
  const blob = await client.downloadFile(file.id);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.originalName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url),1000);
  return true;
}
