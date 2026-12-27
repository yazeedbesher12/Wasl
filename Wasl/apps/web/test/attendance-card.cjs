const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
require('ts-node').register({ transpileOnly: true, skipProject: true, compilerOptions: { module: 'Node16', moduleResolution: 'Node16', jsx: 'react-jsx' } });
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const Module = require('node:module');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  if (name === '@wasl/shared/demo') name = path.join(__dirname, '../../../packages/shared/src/demo');
  return resolve.call(this, name.startsWith('@/') ? path.join(__dirname, '../src', name.slice(2)) : name, ...args);
};
let locale, data, scope;
const load = Module._load;
Module._load = function (name, parent, ...args) {
  if (parent?.filename.endsWith(path.join('connected', 'support.tsx'))) {
    if (name === 'react') return { ...React, useState: initial => React.useState(initial?.key === '' ? { key: scope, data } : initial) };
    if (name === './session') return { useApiSession: () => ({ locale }) };
    if (name === '../motion') return { CountUp: ({ value }) => value };
    if (name === './tutor') return {};
  }
  return load.call(this, name, parent, ...args);
};
let LearnerSupport;
try { ({ LearnerSupport } = require('../src/components/connected/support')); }
finally { Module._load = load; }
const css = ['globals', 'education', 'vibrant', 'stage', 'support'].map(file => readFileSync(path.join(__dirname, '../src/app', file + '.css'), 'utf8').replace(/^@import[^;]+;/gm, '')).join('\n');

test('Attendance Record heading and details stay inside their card in English/Arabic at narrow widths', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    await context.route('**/*', route => route.abort());
    const page = await context.newPage();
    for (const role of ['student', 'parent']) for (locale of ['en', 'ar']) for (const width of [1280, 390, 320]) for (const long of [false, true]) {
      const label = `${role}, ${locale}, ${width}px, long=${long}`;
      const subject = locale === 'ar' ? 'الرياضيات والعلوم ' : 'Mathematics and science ';
      const child = role === 'parent' ? 'synthetic-child' : '';
      const school = role === 'parent' ? 'synthetic-school' : '';
      scope = `${child}:${school}`;
      data = { rate: 100, counts: { PRESENT: 1, ABSENT: 1, LATE: 1, EXCUSED: 1 }, records: ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'].map((status, i) => ({
        id: `synthetic-${i}`, date: '2026-12-20', status,
        class: { subjectNameEn: long ? subject.repeat(12) + 'x'.repeat(150) : subject, subjectNameAr: long ? subject.repeat(12) + 'x'.repeat(150) : subject },
        note: long ? subject.repeat(10) + 'x'.repeat(150) : 'Synthetic attendance note',
      })) };
      const html = renderToStaticMarkup(React.createElement(LearnerSupport, { page: 'attendance', role, child, school, href: () => '' }));
      await page.setViewportSize({ width, height: 900 });
      await page.setContent(`<html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}"><head><style>${css}</style></head><body><div class="connected-workspace" data-role="${role}"><main>${html}</main></div></body></html>`);
      const geometry = await page.locator('section.panel').evaluate(card => {
        const r = card.getBoundingClientRect(), style = getComputedStyle(card);
        const heading = card.querySelector('h2').getBoundingClientRect();
        const clipped = [...card.querySelectorAll('h2, time, li > span, small')].some(element => {
          const range = document.createRange(); range.selectNodeContents(element);
          return [...range.getClientRects()].some(t => t.left < r.left + 15 || t.right > r.right - 15 || t.top < r.top + 15 || t.bottom > r.bottom - 15);
        });
        return { padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(parseFloat),
          headingInset: Math.min(heading.left - r.left, r.right - heading.right, heading.top - r.top), clipped,
          overflow: card.scrollWidth > card.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth };
      });
      assert.ok(geometry.padding.every(p => p >= 16), `${label}: missing card inset ${JSON.stringify(geometry)}`);
      assert.ok(geometry.headingInset >= 16 && !geometry.clipped && !geometry.overflow, `${label}: clipped record ${JSON.stringify(geometry)}`);
      assert.equal(await page.locator('.sp-records > li').count(), 4);
      assert.equal(await page.locator('.sp-records time').first().getAttribute('dateTime'), '2026-12-20');
      assert.equal(await page.locator('.sp-records .status-present').textContent(), locale === 'ar' ? 'حاضر' : 'Present');
    }
    await context.close();
  } finally { await browser.close(); }
});
