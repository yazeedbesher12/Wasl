
import { ENROLLMENT_STATUSES, LINK_STATUSES, PUBLISH_STATUSES, SCHOOL_ROLES, type Page } from '@wasl/shared';
import type { Locale } from '@wasl/shared';
import { all, api } from '@/lib/connected/http';
import type { Row } from '@/lib/connected/catalog';
import { href, isDirectory, label, referenceKeys, references, resource, roles, translate } from './model';

export const pageSize = 15;
export const firstField = '$record';
export function columns(key: string): string[] {
  if (isDirectory(key) || key === 'users') return [firstField, 'email', 'accountStatus', ...(isDirectory(key) ? ['membershipStatus'] : [])];
  if (key === 'enrollments') return ['studentId', 'sectionId', 'status'];
  if (key === 'announcements') return [firstField, 'sectionSubjectId', 'status', 'publishedAt'];
  if (key === 'notifications') return [firstField, 'createdAt', 'readState'];
  const columns = resource(key).columns;
  return ['years','semesters','grades','sections','subjects'].includes(key)
    ? [firstField, ...columns.filter(field => !['name','nameAr','nameEn'].includes(field))]
    : columns;
}
export type Filter = { name: string; options?: readonly string[]; source?: string };
const year: Filter = { name: 'academicYearId', source: 'years' };
const section: Filter = { name: 'sectionId', source: 'sections' };
const active = { name: 'active', options: ['true', 'false'] };
const role = { name: 'role', options: SCHOOL_ROLES };
export function filters(key: string): Filter[] {
  if (isDirectory(key)) return [active];
  switch (key) {
    case 'users': case 'memberships': return [role, active];
    case 'years': return [{ name: 'archived', options: ['false','true'] }];
    case 'semesters': return [year];
    case 'sections': return [year, { name: 'gradeId', source: 'grades' }];
    case 'subjects': return [section];
    case 'assignments': return [year, section, { name: 'teacherId', source: 'teachers' }, { name: 'subjectId', source: 'subjects' }];
    case 'enrollments': return [year, section, { name: 'studentId', source: 'students' }, { name: 'status', options: ENROLLMENT_STATUSES }];
    case 'links': return [{ name: 'parentId', source: 'parents' }, { name: 'studentId', source: 'students' }, { name: 'status', options: LINK_STATUSES }];
    case 'announcements': return [{ name: 'sectionSubjectId', source: 'assignments' }, { name: 'status', options: PUBLISH_STATUSES }];
    case 'notifications': return [{ name: 'read', options: ['read','unread'] }];
    default: return [];
  }
}
export const contextFields = ['academicYearId','gradeId','sectionId','subjectId','teacherId','studentId','parentId','sectionSubjectId'];
const localFilters = ['archived','gradeId','teacherId','studentId','parentId','subjectId'];
const joinedSearch = new Set(['assignments','enrollments','links']);
export const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function readFilters(key: string, params: URLSearchParams) {
  return Object.fromEntries(filters(key).map(filter => {
    const value = params.get(filter.name) ?? '';
    const valid = filter.options ? filter.options.includes(value) : idPattern.test(value);
    return [filter.name, valid ? value : ''];
  }));
}
export function listHref(key: string, params: URLSearchParams, page = 1) {
  const result = new URLSearchParams();
  const search = params.get('search')?.trim().slice(0, 200);
  if (search) result.set('search', search);
  for (const [field, value] of Object.entries(readFilters(key, params))) if (value) result.set(field, value);
  if (page > 1) result.set('page', String(page));
  return href(key, '', result);
}

export function recordHref(key: string, id: string, returnTo: string, suffix = '') {
  return href(key, '/' + id + suffix, new URLSearchParams({ from: returnTo }));
}
export function newHref(key: string, returnTo: string, values?: URLSearchParams) {
  const search = new URLSearchParams({ from: returnTo });
  for (const field of contextFields) {
    const value = values?.get(field);
    if (value && idPattern.test(value)) search.set(field, value);
  }
  return href(key, '/new', search);
}
export function safeBack(key: string, value: string | null) {
  if (value && value.startsWith('/school/') && !/[\\\r\n]/.test(value)) {
    const url = new URL(value, 'http://local.invalid');
    if (url.pathname === value.split('?')[0] && url.pathname !== '/school/notifications/new') {
      const [, , resourceKey, id, ...rest] = url.pathname.split('/');
      if (!rest.length && Object.hasOwn({ teachers: 1, students: 1, parents: 1, ...resources }, resourceKey) && (!id || idPattern.test(id))) {
        return url.pathname + url.search;
      }
    }
  }
  return href(key);
}

export const resources = Object.fromEntries([
  'users','memberships','years','semesters','grades','sections','subjects','assignments','enrollments','links','announcements','notifications',
].map(key => [key, true]));

export function filterLabel(locale: Locale, name: string) {
  return translate(locale, { active: 'membershipStatus', sectionSubjectId: 'audience', read: 'readState' }[name] ?? name);
}
export function optionLabel(locale: Locale, name: string, value: string) {
  const t = (key: string) => translate(locale, key);
  if (name === 'active') return t(value === 'true' ? 'accessActive' : 'accessInactive');
  if (name === 'archived') return t(value === 'true' ? 'closedYear' : 'openYear');
  return t(value);
}
export function filterSources(key: string) {
  return referenceKeys([...columns(key), ...filters(key).map(filter => filter.name), ...(key === 'sections' ? ['gradeId','academicYearId'] : [])]);
}
export async function readList(key: string, params: URLSearchParams, locale: Locale) {
  const page = Math.max(1, Math.min(1000000, Number.parseInt(params.get('page') ?? '1', 10) || 1));
  const selected = readFilters(key, params);
  const search = params.get('search')?.trim().slice(0, 200) ?? '';
  const matchingName = !!search && joinedSearch.has(key);
  const locally = Object.entries(selected).filter(([key,value]) => value && localFilters.includes(key));
  const server = new URLSearchParams(Object.entries(selected).filter(([key,value]) => value && !localFilters.includes(key)));
  if (isDirectory(key)) server.set('role', roles[key]);
  if (search && !matchingName) server.set('search', search);
  const local = !!locally.length || matchingName;
  const refsPromise = references(filterSources(key));
  const memberships = isDirectory(key)
    ? all<Row>('memberships?' + new URLSearchParams({ role: roles[key], sort: 'id' }))
    : Promise.resolve([]);
  const path = resource(key).path;
  if (!local) { server.set('page', String(page)); server.set('limit', String(pageSize)); }
  const rowsPromise = local ? all<Row>(path + '?' + server).then(items => ({ items, total: items.length }))
    : api<Page<Row>>(path + '?' + server);
  const [refs, result, people] = await Promise.all([refsPromise, rowsPromise, memberships]);
  if (!local) return { ...result, refs, people, page };
  const needle = search.toLocaleLowerCase(locale);
  const rows = result.items.filter(row => locally.every(([field, value]) => String(row[field]) === value)
    && (!matchingName || label(row, key, refs, locale).toLocaleLowerCase(locale).includes(needle)));
  const first = (page - 1) * pageSize;
  return { items: rows.slice(first, first + pageSize), total: rows.length, refs, people, page };
}

export async function readRecord(key: string, id: string) {
  const fields = ['academicYearId','gradeId','studentId','parentId','teacherId','sectionId','subjectId','sectionSubjectId','userId'];
  const needs = [...resource(key).columns, ...columns(key), ...resource(key).fields.map(field => field.key)];
  const reference = referenceKeys(needs.filter(field => fields.includes(field)));
  const [row, refs] = await Promise.all([api<Row>(resource(key).path + '/' + id), references(reference)]);
  return { row, refs };
}
