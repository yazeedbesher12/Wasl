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
const { formatSchoolDate } = require('@wasl/shared');
let locale, states, hook;
const box = ({ children }) => React.createElement('div', null, children);
const visuals = new Proxy({}, { get: (_, key) => key === 'motion' ? new Proxy({}, { get: () => box }) : box });
const load = Module._load;
Module._load = function (name, parent, ...args) {
  if (parent?.filename.endsWith(path.join('connected', 'workspace.tsx'))) {
    if (name === 'react') return { ...React, useState: () => [states[hook++], () => {}] };
    if (name === './session') return { home: () => '/', useApiSession: () => ({ ready: true, locale, user: { id: 'qa', fullName: 'QA student', activeRole: 'STUDENT', activeSchoolId: 'school-one', memberships: [] } }) };
    if (name === 'next/navigation') return { usePathname: () => '/student/notifications', useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) };
    if (name === './record-form' || name === './workflows') return {};
    if (name === './support') return { supportPages: [] };
    if (['../education', '../edu-art', '../motion'].includes(name)) return visuals;
  }
  return load.call(this, name, parent, ...args);
};
let ApiWorkspace;
try { ({ ApiWorkspace } = require('../src/components/connected/workspace')); }
finally { Module._load = load; }
const createdAt = '2026-12-20T21:30:00.000Z';
const readAt = '2026-12-21T10:45:00.000Z';
function render(detail, read) {
  const id = detail ? 'synthetic-notification' : undefined;
  const row = { id: 'synthetic-notification', title: 'Submission received', titleAr: 'تم استلام التسليم', type: 'SUBMISSION_RECEIVED', createdAt, readAt: read ? readAt : null };
  const scope = JSON.stringify(['qa:school-one:STUDENT', 'student', 'notifications', id, false, '', '', '', '', 1, '', 0, locale === 'ar']);
  states = [[row], detail ? row : undefined, 1, {}, [], false, '', '', false, false, 0, '', 1, '', scope]; hook = 0;
  return renderToStaticMarkup(React.createElement(ApiWorkspace, { role: 'student', path: id ? ['notifications', id] : ['notifications'] }));
}

test('notification lists and details format created/read timestamps for the current locale', () => {
  for (locale of ['en', 'ar']) for (const detail of [false, true]) for (const read of [false, true]) {
    const html = render(detail, read);
    const times = [...html.matchAll(/<time[^>]*datetime="([^"]+)"[^>]*>([^<]+)<\/time>/gi)];
    assert.equal(times.length, read ? 2 : 1, `${locale}, detail=${detail}, read=${read}: missing semantic dates`);
    for (const [, timestamp, text] of times) {
      assert.equal(text, formatSchoolDate(locale, timestamp, true));
      assert.notEqual(text, timestamp);
    }
    assert.ok(html.includes(detail ? 'definition-list' : 'record-card-body'));
    assert.ok(read || html.includes(locale === 'ar' ? 'تعليم كمقروء' : 'Mark read'));
  }
});
