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
let locale = 'en', assessment;
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === 'react') return { ...React, useState: initial => React.useState(initial === undefined ? assessment : initial) };
  if (name === './session') return { useApiSession: () => ({ locale }), client: new Proxy({}, { get: () => () => { throw new Error('Receipt layout test must not call the API'); } }) };
  return load.call(this, name, ...args);
};
let SubmissionPanel;
try { ({ SubmissionPanel } = require('../src/components/connected/workflows')); }
finally { Module._load = load; }
// Match the root layout's stylesheet order without starting Next or touching saved work.
const css = ['globals', 'education', 'vibrant', 'stage', 'support'].map(file =>
  readFileSync(path.join(__dirname, '../src/app', file + '.css'), 'utf8').replace(/^@import[^;]+;/gm, '')).join('\n');
const receiptId = '00000000-0000-4000-8000-000000000777';
function markup(long, released) {
  const text = locale === 'ar' ? 'تقييم تدريبي طويل يوضح تفاصيل التسليم وملاحظات المعلم ' : 'Long practice assessment with submission details and teacher feedback ';
  assessment = { title: long ? text.repeat(12) + 'x'.repeat(160) : 'Fictional open practice', totalPoints: 10, questions: [], status: 'OPEN' };
  const row = { id: receiptId, assessmentId: 'synthetic-assessment', status: released ? 'GRADED' : 'SUBMITTED', submittedAt: '2026-12-20T10:00:00Z', score: released ? 8 : null,
    feedback: long && released ? text.repeat(15) + 'x'.repeat(200) : null, answers: [{ id: 'synthetic-answer', questionId: 'synthetic-question', response: long ? text.repeat(15) + 'x'.repeat(200) : 'A synthetic answer', score: null, fileKey: null }] };
  return renderToStaticMarkup(React.createElement(SubmissionPanel, { row, role: 'STUDENT', busy: false,
    run: () => { throw new Error('Unexpected mutation'); }, dirty() {}, download: () => { throw new Error('Unexpected download'); } }));
}

test('submission receipt stays padded, readable and unclipped in LTR/RTL at desktop and narrow widths', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    await context.route('**/*', route => route.abort());
    const page = await context.newPage();
    for (locale of ['en', 'ar']) for (const width of [1280, 390, 320]) for (const long of [false, true]) for (const released of [false, true]) {
      const label = `${locale}, ${width}px, long=${long}, released=${released}`;
      await page.setViewportSize({ width, height: 800 });
      await page.setContent(`<html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}"><head><style>${css}</style></head><body><div class="connected-workspace" data-role="student"><main>${markup(long, released)}</main></div></body></html>`);
      const geometry = await page.locator('section.panel').evaluate(card => {
        const rect = card.getBoundingClientRect();
        const style = getComputedStyle(card);
        const children = [...card.children].map(child => {
          const r = child.getBoundingClientRect();
          return { tag: child.tagName, left: r.left - rect.left, right: rect.right - r.right, top: r.top - rect.top, bottom: rect.bottom - r.bottom, overflow: child.scrollWidth > child.clientWidth + 1 };
        });
        const textOverflow = [...card.querySelectorAll('h2, h3, p')].some(element => {
          const range = document.createRange(); range.selectNodeContents(element);
          return [...range.getClientRects()].some(r => r.left < rect.left + 12 || r.right > rect.right - 12 || r.top < rect.top + 12 || r.bottom > rect.bottom - 12);
        });
        return { padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(parseFloat), children, textOverflow,
          pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
          gaps: children.slice(1, 5).map((child, i) => child.top - (rect.height - children[i].bottom)),
          direction: style.direction };
      });
      assert.ok(geometry.padding.every(n => n >= 16), `${label}: missing card padding ${JSON.stringify(geometry)}`);
      assert.ok(geometry.children.every(c => c.left >= 16 && c.right >= 16 && c.top >= 16 && c.bottom >= 16 && !c.overflow), `${label}: clipped content ${JSON.stringify(geometry)}`);
      assert.ok(geometry.gaps.every(n => n >= 8), `${label}: crowded receipt metadata`);
      assert.equal(geometry.textOverflow, false, `${label}: text crosses card padding`);
      assert.equal(geometry.pageOverflow, false, `${label}: horizontal page overflow`);
      assert.equal(geometry.direction, locale === 'ar' ? 'rtl' : 'ltr');
      assert.equal(await page.locator('section.panel > p[dir="ltr"]').textContent(), receiptId);
      assert.ok((await page.locator('section.panel').textContent()).includes(released ? '8 / 10' : locale === 'ar' ? 'لم تُنشر النتيجة بعد.' : 'Result not released yet.'));
      assert.equal(await page.getByRole('button', { name: /Save grading|حفظ التصحيح/ }).count(), 0);
    }
    await context.close();
  } finally { await browser.close(); }
});
