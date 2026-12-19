const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
require('ts-node').register({ transpileOnly: true, skipProject: true, compilerOptions: { module: 'Node16', moduleResolution: 'Node16', jsx: 'react-jsx' } });
const Module = require('node:module');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  return resolve.call(this, name.startsWith('@/') ? path.join(__dirname, '../src', name.slice(2)) : name, ...args);
};
const { requestError, translate } = require('../src/components/school/model');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const runtime = require('react/jsx-runtime');
let row, form, locale = 'en';
const writes = [];
const load = Module._load;
const box = ({ children }) => React.createElement('div', null, children);
Module._load = function (name, ...args) {
  if (name === 'react/jsx-runtime') return { ...runtime, jsx: (type, props, ...rest) => {
    if (type === 'form') form = props;
    return runtime.jsx(type, props, ...rest);
  }, jsxs: (type, props, ...rest) => {
    if (type === 'form') form = props;
    return runtime.jsxs(type, props, ...rest);
  } };
  if (name === 'next/navigation') return { useRouter: () => ({ push() {} }) };
  if (name === 'next/link') return box;
  if (name === './records') return { ScreenHeader: box, Value: box };
  if (name === '@/lib/connected/http') return { api: async (...input) => { writes.push(input); return row; } };
  if (name === './state') return {
    useSchoolLanguage: () => ({ locale, t: key => translate(locale, key) }),
    useSchoolLoad: () => ({ data: { row, refs: {}, eligible: {} } }),
    useSchoolMutation: () => ({ busy: false, run: operation => operation() }), MutationError: () => null,
  };
  if (name === '@/components/design-system') return new Proxy({}, { get: (_, key) => key === 'TextField'
    ? ({ label, hint, error, ...props }) => React.createElement('label', null, label, React.createElement('input', props), hint, error)
    : box });
  return load.call(this, name, ...args);
};
let Editor;
try { ({ Editor } = require('../src/components/school/editor')); }
finally { Module._load = load; }
function render(record) {
  row = record;
  return renderToStaticMarkup(React.createElement(Editor, { area: 'grades', id: row?.id, query: '', back: '/school/grades' }));
}

test('grade create/edit inputs advertise nonnegative integer bounds in both languages', () => {
  for (locale of ['en', 'ar']) for (const record of [undefined, { id: 'synthetic', name: 'Synthetic grade', level: 0 }]) {
    const html = render(record);
    const input = html.match(/<input[^>]*name="level"[^>]*>/)?.[0];
    assert.ok(input);
    assert.match(input, /min="0"/);
    assert.match(input, /max="2147483647"/);
    assert.match(input, /step="1"/);
    assert.ok(html.includes(translate(locale, 'levelHelp')));
  }
});

test('grade submit rejects invalid levels before sending a mutation, while accepting zero and larger levels', async t => {
  locale = 'en';
  const original = global.requestAnimationFrame;
  global.requestAnimationFrame = callback => callback();
  t.after(() => { if (original === undefined) delete global.requestAnimationFrame; else global.requestAnimationFrame = original; });
  for (const level of [-1, -0.5, 1.5, 2147483648, '', 0, 88, 2147483647]) {
    writes.length = 0;
    let focused;
    render({ id: 'synthetic', name: 'Synthetic grade', level });
    form.onSubmit({ preventDefault() {}, currentTarget: { elements: { namedItem: name => ({ focus: () => { focused = name; } }) } } });
    await Promise.resolve();
    if (level === '' || level < 0 || !Number.isInteger(level) || level > 2147483647) {
      assert.equal(writes.length, 0, `invalid level ${level} reached the API`);
      assert.equal(focused, 'level');
    } else {
      assert.equal(writes.length, 1);
      assert.deepEqual(writes[0][2], { name: 'Synthetic grade', level });
    }
  }
});

test('grade API validation errors have actionable Arabic and English messages', () => {
  const error = { status: 400, body: { message: 'Validation failed', details: ['Grade level must be a whole number from 0 to 2147483647'] } };
  assert.match(requestError('en', error), /whole number.*0.*2147483647/);
  assert.notEqual(requestError('ar', error), requestError('en', error));
  assert.notEqual(requestError('ar', error), translate('ar', 'invalidInput'));
});
