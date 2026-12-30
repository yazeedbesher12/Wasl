const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
require('ts-node').register({ transpileOnly: true, skipProject: true, compilerOptions: { module: 'Node16', moduleResolution: 'Node16', jsx: 'react-jsx' } });
const Module = require('node:module');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  if (name === '@wasl/shared/demo') name = path.join(__dirname, '../../../packages/shared/src/demo');
  return resolve.call(this, name.startsWith('@/') ? path.join(__dirname, '../src', name.slice(2)) : name, ...args);
};
const { requestError } = require('../src/components/school/model');
const calendar = require('../../../packages/shared/src/localization');

test('attendance calendar day follows Hebron, including winter and summer midnight', () => {
  assert.equal(typeof calendar.schoolCalendarDay, 'function');
  for (const [instant, expected] of [
    ['2026-12-19T21:30:00Z', '2026-12-19'],
    ['2026-12-19T22:00:00Z', '2026-12-20'],
    ['2026-07-19T20:59:59Z', '2026-07-19'],
    ['2026-07-19T21:00:00Z', '2026-07-20'],
  ]) assert.equal(calendar.schoolCalendarDay(new Date(instant)), expected);
});

test('attendance errors explain the correction in both languages', () => {
  const error = { status: 400, body: { message: 'Attendance cannot be recorded for a future day' } };
  assert.match(requestError('en', error), /Asia\/Hebron/);
  assert.match(requestError('en', error), /today or an earlier date/i);
  assert.match(requestError('ar', error), /Asia\/Hebron/);
  assert.notEqual(requestError('ar', error), requestError('en', error));
  assert.match(requestError('en', { status: 400, body: { message: 'Use a valid YYYY-MM-DD calendar date' } }), /YYYY-MM-DD/);
  assert.match(requestError('en', { status: 400, body: { message: 'Each student can appear once' } }), /once/);
  assert.match(requestError('en', { status: 400, body: { message: 'Validation failed', details: ['entries.0.note must be shorter than or equal to 500 characters'] } }), /500/);
});

test('rendered attendance picker defaults and limits to the school day on devices ahead and behind', t => {
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const load = Module._load;
  // Supply session/data context without a browser, network requests or a live server.
  const box = ({ children }) => React.createElement('div', null, children);
  Module._load = function (name, ...args) {
    if (name === '@/components/connected/session') return { useApiSession: () => ({ locale: 'en', user: { activeRole: 'SCHOOL_ADMIN' } }) };
    if (name === 'next/navigation') return { usePathname: () => '/school/attendance' };
    if (name === '@/components/connected/support') return {};
    if (name === '@/components/school/state') return { useSchoolLoad: () => ({ data: [] }) };
    if (name === '@/components/design-system') return new Proxy({}, { get: (_, key) => key === 'TextField'
      ? ({ label, hint, ...props }) => React.createElement('label', null, label, React.createElement('input', props), hint)
      : box });
    return load.call(this, name, ...args);
  };
  let StaffSupport;
  try { ({ StaffSupport } = require('../src/components/support/staff')); }
  finally { Module._load = load; }
  const originalZone = process.env.TZ;
  t.after(() => { if (originalZone === undefined) delete process.env.TZ; else process.env.TZ = originalZone; });
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-19T21:30:00Z') });
  for (const zone of ['Europe/Moscow', 'America/Los_Angeles']) {
    process.env.TZ = zone;
    const html = renderToStaticMarkup(React.createElement(StaffSupport, { area: 'attendance' }));
    assert.match(html, /type="date"[^>]*max="2026-12-19"[^>]*value="2026-12-19"/);
    assert.match(html, /Asia\/Hebron/);
  }
  t.mock.timers.setTime(new Date('2026-12-19T22:30:00Z').getTime());
  assert.match(renderToStaticMarkup(React.createElement(StaffSupport, { area: 'attendance' })), /max="2026-12-20"[^>]*value="2026-12-20"/);
});
