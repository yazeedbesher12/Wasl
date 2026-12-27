const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync, existsSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
require('ts-node').register({ transpileOnly: true, skipProject: true, compilerOptions: { module: 'Node16', moduleResolution: 'Node16', jsx: 'react-jsx' } });
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const runtime = require('react/jsx-runtime');
const Module = require('node:module');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  if (name === '@wasl/shared/demo') name = path.join(__dirname, '../../../packages/shared/src/demo');
  return resolve.call(this, name.startsWith('@/') ? path.join(__dirname, '../src', name.slice(2)) : name, ...args);
};
let controls;
const load = Module._load;
Module._load = function (name, parent, ...args) {
  if (name === 'react/jsx-runtime' && parent?.filename.endsWith(path.join('connected', 'header.tsx'))) {
    const capture = method => (type, props, ...rest) => {
      if (type === 'select') controls[props.className === 'context-select' ? 'context' : 'navigate'] = props;
      if (type === 'button') controls[props.className?.includes('signout-button') ? 'logout' : props.lang] = props;
      return runtime[method](type, props, ...rest);
    };
    return { ...runtime, jsx: capture('jsx'), jsxs: capture('jsxs') };
  }
  return load.call(this, name, parent, ...args);
};
let WorkspaceHeader;
try { ({ WorkspaceHeader } = require('../src/components/connected/header')); }
finally { Module._load = load; }
const css = ['globals', 'education', 'vibrant', 'stage', 'support'].map(file => readFileSync(path.join(__dirname, '../src/app', file + '.css'), 'utf8').replace(/^@import[^;]+;/gm, '')).join('\n');
const calls = [];
function render(locale = 'en', long = false, busy = false, role = 'STUDENT') {
  controls = {};
  const name = locale === 'ar' ? 'آدم خليل' : 'Adam Khalil';
  const school = locale === 'ar' ? 'مدرسة النور' : 'Al Nour School';
  const user = { id: 'synthetic-user', email: 'synthetic@wasl.test', fullName: long ? (name + ' ').repeat(14) + 'x'.repeat(60) : name,
    preferredLanguage: locale, activeRole: role, activeSchoolId: 'school-one', memberships: [
      { schoolId: 'school-one', schoolName: long ? (school + ' ').repeat(15) : school, role },
      { schoolId: 'school-two', schoolName: 'Second synthetic school', role },
    ] };
  return renderToStaticMarkup(React.createElement(WorkspaceHeader, { user, locale, busy,
    navigationValue: 'results', destinations: [{ value: 'results', label: locale === 'ar' ? 'النتائج' : 'Results' }, { value: 'lessons', label: locale === 'ar' ? 'الدروس' : 'Lessons' }],
    onSignOut: () => calls.push(['logout']), onLocale: value => calls.push(['locale', value]),
    onSwitch: (...args) => calls.push(['switch', ...args]), onNavigate: value => calls.push(['navigate', value]),
  }));
}

test('header retains accessible controls, context values and callbacks in both languages', () => {
  for (const locale of ['en', 'ar']) {
    calls.length = 0;
    const html = render(locale);
    assert.match(html, /class="header-account"|class="topbar-start header-account"/);
    assert.equal(controls.logout.disabled, false);
    assert.equal(controls.context['aria-label'], locale === 'ar' ? 'المدرسة والدور' : 'School and role');
    assert.equal(controls.navigate['aria-label'], locale === 'ar' ? 'انتقل إلى' : 'Navigate');
    assert.equal(controls[locale]['aria-pressed'], true);
    controls.logout.onClick(); controls.ar.onClick(); controls.en.onClick();
    controls.context.onChange({ target: { value: JSON.stringify({ schoolId: 'school-two', role: 'STUDENT' }) } });
    controls.navigate.onChange({ target: { value: 'lessons' } });
    assert.deepEqual(calls, [['logout'], ['locale', 'ar'], ['locale', 'en'], ['switch', 'school-two', 'STUDENT'], ['navigate', 'lessons']]);
    render(locale, false, true);
    assert.equal(controls.logout.disabled, true);
    assert.equal(controls.context.disabled, true);
  }
});

test('header account placement, wrapping, phone navigation and keyboard focus work in LTR and RTL', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const font = path.join(__dirname, '../public/fonts/NotoSansArabic.ttf');
    await context.route('**/*', route => new URL(route.request().url()).pathname === '/fonts/NotoSansArabic.ttf' && existsSync(font)
      ? route.fulfill({ body: readFileSync(font), contentType: 'font/ttf' }) : route.abort());
    const page = await context.newPage();
    for (const role of ['STUDENT', 'PARENT']) for (const locale of ['en', 'ar']) for (const width of [1440, 1100, 900, 768, 600, 390, 320]) for (const long of [false, true]) {
      const label = `${role}, ${locale}, ${width}px, long=${long}`;
      await page.setViewportSize({ width, height: 900 });
      await page.setContent(`<html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}"><head><base href="http://wasl-layout.invalid/"><style>${css}</style></head><body><div class="admin-shell connected-workspace" data-role="${role.toLowerCase()}"><aside class="sidebar" aria-hidden="true"></aside><main class="admin-main">${render(locale, long, false, role)}<h1 style="padding:24px">Results</h1></main></div></body></html>`);
      await page.evaluate(() => document.fonts.ready);
      const geometry = await page.locator('.workspace-header').evaluate(header => {
        const rect = element => { const r = element.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
        const bounds = rect(header), button = rect(header.querySelector('.signout-button')), identity = rect(header.querySelector('.header-identity'));
        const visible = [...header.querySelectorAll('button, select, .header-identity')].filter(e => e.getBoundingClientRect().width > 0);
        const range = document.createRange(); range.selectNodeContents(header.querySelector('.header-identity strong'));
        const textClipped = [...range.getClientRects()].some(r => r.left < bounds.left || r.right > bounds.right || r.top < bounds.top || r.bottom > bounds.bottom);
        return { bounds, button, identity, textClipped, roundness: parseFloat(getComputedStyle(header).borderRadius),
          clipped: visible.some(e => { const r = rect(e); return r.left < bounds.left || r.right > bounds.right || r.top < bounds.top || r.bottom > bounds.bottom; }),
          overlap: visible.some((e, i) => visible.slice(i + 1).some(other => { const a = rect(e), b = rect(other); return a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1; })),
          pageOverflow: document.documentElement.scrollWidth > innerWidth,
          sameAccount: header.querySelector('.header-account').contains(header.querySelector('.signout-button')),
          navigateVisible: header.querySelector('.header-navigation').getBoundingClientRect().width > 0 };
      });
      assert.ok(geometry.sameAccount && geometry.roundness >= 24, `${label}: missing account group or rounded header`);
      assert.equal(geometry.clipped || geometry.textClipped || geometry.overlap || geometry.pageOverflow, false, `${label}: ${JSON.stringify(geometry)}`);
      assert.ok(locale === 'en' ? geometry.button.right <= geometry.identity.left : geometry.button.left >= geometry.identity.right, `${label}: sign out is not at the account's leading edge`);
      assert.ok(Math.abs((locale === 'en' ? geometry.button.left - geometry.bounds.left : geometry.bounds.right - geometry.button.right) - (width <= 600 ? 15 : 23)) < 2, `${label}: sign out is not at the far edge`);
      assert.equal(geometry.navigateVisible, width <= 900, `${label}: phone Navigate visibility`);
      await page.evaluate(() => {
        const marker = document.createElement('span'); marker.tabIndex = -1;
        document.querySelector('.workspace-header').before(marker); marker.focus();
      });
      await page.keyboard.press('Tab');
      assert.equal(await page.locator('.signout-button').evaluate(e => e === document.activeElement), true, `${label}: focus order (${await page.evaluate(() => document.activeElement.outerHTML)})`);
      assert.ok(await page.locator('.signout-button').evaluate(e => parseFloat(getComputedStyle(e).outlineWidth) >= 2), `${label}: invisible focus`);
      if (process.env.WASL_HEADER_ARTIFACTS && role === 'STUDENT' && !long && ((width === 1440 && locale === 'en') || (width === 390 && locale === 'ar'))) {
        mkdirSync(process.env.WASL_HEADER_ARTIFACTS, { recursive: true });
        await page.screenshot({ path: path.join(process.env.WASL_HEADER_ARTIFACTS, `header-${locale}-${width}.png`), fullPage: true });
      }
    }
    await context.close();
  } finally { await browser.close(); }
});

test('workspace header actions retain the unsaved-work guard in both languages', t => {
  let headerProps, hook = 0, dirty = false, locale = 'en';
  const events = [];
  const box = ({ children }) => React.createElement('div', null, children);
  const visuals = new Proxy({}, { get: (_, key) => key === 'motion' ? new Proxy({}, { get: () => box }) : box });
  const originalLoad = Module._load;
  Module._load = function (name, parent, ...args) {
    if (parent?.filename.endsWith(path.join('connected', 'workspace.tsx'))) {
      if (name === 'react') return { ...React, useState: initial => React.useState(hook++ === 9 ? dirty : initial) };
      if (name === 'react/jsx-runtime') {
        const capture = method => (type, props, ...rest) => {
          if (type === WorkspaceHeader) headerProps = props;
          return runtime[method](type, props, ...rest);
        };
        return { ...runtime, jsx: capture('jsx'), jsxs: capture('jsxs') };
      }
      if (name === './session') return { home: () => '/student/dashboard', useApiSession: () => ({
        ready: false, busy: false, locale,
        user: { id: 'qa', fullName: 'QA student', activeRole: 'STUDENT', activeSchoolId: 'school-one', memberships: [] },
        logout: () => events.push(['logout']), setLocale: value => events.push(['locale', value]),
        switchContext: (...values) => events.push(['switch', ...values]),
      }) };
      if (name === 'next/navigation') return { usePathname: () => '/student/results', useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: href => events.push(['navigate', href]) }) };
      if (name === './record-form' || name === './workflows') return {};
      if (name === './support') return { supportPages: [] };
      if (['../education', '../edu-art', '../motion'].includes(name)) return visuals;
    }
    return originalLoad.call(this, name, parent, ...args);
  };
  let ApiWorkspace;
  try { ({ ApiWorkspace } = require('../src/components/connected/workspace')); }
  finally { Module._load = originalLoad; }
  const originalWindow = global.window;
  t.after(() => { if (originalWindow === undefined) delete global.window; else global.window = originalWindow; });
  for (locale of ['en', 'ar']) for (dirty of [false, true]) for (const approve of [false, true]) {
    events.length = 0; hook = 0;
    let asked = 0;
    global.window = { confirm: () => { asked++; return approve; } };
    renderToStaticMarkup(React.createElement(ApiWorkspace, { role: 'student', path: ['results'] }));
    headerProps.onSignOut(); headerProps.onLocale('ar'); headerProps.onLocale('en');
    headerProps.onSwitch('school-two', 'PARENT'); headerProps.onNavigate('lessons');
    assert.equal(asked, dirty ? 5 : 0);
    assert.deepEqual(events, dirty && !approve ? [] : [['logout'], ['locale', 'ar'], ['locale', 'en'], ['switch', 'school-two', 'PARENT'], ['navigate', '/student/lessons']]);
  }
});
