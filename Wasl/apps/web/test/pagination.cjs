const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
require('ts-node').register({ transpileOnly: true, skipProject: true, compilerOptions: { module: 'Node16', moduleResolution: 'Node16', jsx: 'react-jsx' } });
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const Module = require('node:module');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  if (name === '@wasl/shared/demo') name = path.join(__dirname, '../../../packages/shared/src/demo');
  return resolve.call(this, name.startsWith('@/') ? path.join(__dirname, '../src', name.slice(2)) : name, ...args);
};
let scenario, stateIndex;
const setters = [];
const box = ({ children }) => React.createElement('div', null, children);
const visuals = new Proxy({}, { get: (_, key) => key === 'motion' ? new Proxy({}, { get: () => box }) : box });
const load = Module._load;
Module._load = function (name, parent, ...args) {
  if (name === 'react' && parent?.filename.endsWith(path.join('connected', 'workspace.tsx'))) return { ...React, useState: () => {
    const index = stateIndex++;
    return [scenario.states[index], next => setters.push({ index, next })];
  } };
  if (name === 'next/navigation') return { usePathname: () => `/${scenario.role}/${scenario.area}`, useSearchParams: () => new URLSearchParams(scenario.search), useRouter: () => ({}) };
  if (name === 'next/link') return ({ href, children, ...props }) => React.createElement('a', { ...props, href }, children);
  if (name === './session') return { useApiSession: () => ({ ready: true, locale: scenario.locale, user: scenario.user }), home: () => '/' };
  if (name === './record-form' || name === './workflows') return {};
  if (name === './support') return { supportPages: [] };
  if (['../education', '../edu-art', '../motion'].includes(name)) return visuals;
  return load.call(this, name, parent, ...args);
};
let ApiWorkspace;
try { ({ ApiWorkspace } = require('../src/components/connected/workspace')); }
finally { Module._load = load; }

function render({ role = 'student', area = 'results', locale = 'en', page = 1, total = 0, items = [], query = '' } = {}) {
  const activeRole = role === 'student' ? 'STUDENT' : 'PARENT';
  const child = role === 'parent' ? 'synthetic-child' : '';
  const school = role === 'parent' ? 'synthetic-school' : '';
  const user = { id: 'synthetic-qa-user', fullName: 'QA learner', activeRole, activeSchoolId: 'synthetic-school', memberships: [] };
  const scope = JSON.stringify([`${user.id}:${user.activeSchoolId}:${activeRole}`, role, area, undefined, false, child, school, '', '', page, query, 0, locale === 'ar']);
  scenario = { role, area, locale, user, search: new URLSearchParams({ child, school }).toString(),
    // Supply a settled, scoped list. Effects never run and no API/server is used.
    states: [items, undefined, total, {}, [], false, '', '', false, false, 0, query, page, '', scope] };
  stateIndex = 0; setters.length = 0;
  const html = renderToStaticMarkup(React.createElement(ApiWorkspace, { role, path: [area] }));
  const footer = html.match(/<div class="pagination">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(footer, 'Expected the shared connected-list pagination to render');
  return footer;
}

test('empty connected lists report no results with both controls disabled in English and Arabic', () => {
  for (const role of ['student', 'parent']) for (const area of ['results', 'lessons', 'resources', 'tasks', 'notifications']) for (const locale of ['en', 'ar']) for (const page of [1, 3]) for (const query of ['', 'no-match']) {
    const html = render({ role, area, locale, page, query });
    assert.ok(html.includes(locale === 'ar' ? 'لا نتائج' : 'No results'), `${role}/${area}, ${locale}, page ${page}: ${html}`);
    assert.equal((html.match(/disabled=""/g) ?? []).length, 2);
    assert.doesNotMatch(html, /1\s*[·–-]\s*0/);
  }
});

test('staff and connected lists share the same empty-range formatter and retain Arabic plurals', () => {
  const { countSummary } = require('../src/lib/pagination');
  assert.equal(require('../src/components/school/model').countSummary, countSummary);
  for (const [total, first, last] of [[0, 1, 0], [30, 0, 30], [30, 61, 30]]) {
    assert.equal(countSummary('en', total, first, last), 'No results');
    assert.equal(countSummary('ar', total, first, last), 'لا نتائج');
  }
  assert.equal(countSummary('ar', 1, 1, 1), 'نتيجة واحدة');
  assert.equal(countSummary('ar', 2, 1, 2), 'نتيجتان');
  assert.match(countSummary('ar', 25, 21, 25), /عرض .* من .* نتيجة/);
});

test('populated lists show real row ranges and preserve previous/next states', () => {
  const item = n => ({ id: `synthetic-${n}`, title: 'Released result', score: 8, totalPoints: 10 });
  for (const [page, total, count, summary, disabled] of [[1, 1, 1, '1–1 of 1 result', 2], [1, 25, 20, '1–20 of 25 results', 1], [2, 25, 5, '21–25 of 25 results', 1], [2, 60, 20, '21–40 of 60 results', 0]]) {
    const html = render({ page, total, items: Array.from({ length: count }, (_, i) => item(i)) });
    assert.ok(html.includes(summary), html);
    assert.equal((html.match(/disabled=""/g) ?? []).length, disabled);
  }
});
