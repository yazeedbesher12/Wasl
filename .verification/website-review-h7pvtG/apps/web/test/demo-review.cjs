/** Read-only browser review of the persistent local three-role demo seed. */
const assert = require('node:assert/strict');
const { readFileSync, mkdirSync } = require('node:fs');
const { resolve } = require('node:path');
const { chromium } = require('playwright');

const root = resolve(__dirname, '../../..');
const env = readFileSync(resolve(root, process.env.WASL_DEV_ENV_FILE || '.env.postgres.local'), 'utf8');
const password = /^WASL_DEV_ADMIN_PASSWORD=([a-f0-9]{48})$/m.exec(env)?.[1];
assert(password, 'A configured local demo password is required.');
const base = new URL(process.env.WASL_TEST_WEB_URL || 'http://127.0.0.1:3000').origin;
const artifact = resolve(root, process.env.WASL_TEST_ARTIFACTS || '.verification/local-demo');
const fixture = (name) => readFileSync(resolve(root, 'apps/api/prisma/demo-fixtures', name));
const id = (n) => `de000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const demoRows = (page) => page.items.filter(row => (row.id ?? row.assignment?.id)?.startsWith('de000000-'));

async function json(page, path) {
  const result = await page.evaluate(async (path) => {
    const response = await fetch('/api/wasl/' + path, { cache: 'no-store' });
    return { status: response.status, body: await response.json() };
  }, path);
  assert.equal(result.status, 200, `GET ${path}: ${result.status} ${JSON.stringify(result.body)}`);
  return result.body;
}

async function visit(page, path, label, expected) {
  await page.goto(base + path);
  await page.getByRole('heading', { level: 1 }).waitFor();
  if (expected) await page.getByText(expected, { exact: false }).filter({ visible: true }).first().waitFor();
  assert.equal(await page.locator('.ds-root').count(), 1, `Shared workspace layout: ${path}`);
  await page.screenshot({ path: resolve(artifact, label + '.png'), fullPage: true });
}

async function login(browser, email, rolePath) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  await page.goto(base + '/login');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(password);
  const response = page.waitForResponse(r => r.url().endsWith('/api/wasl/auth/login') && r.request().method() === 'POST');
  await page.locator('form.login-card button').last().click();
  assert.equal((await response).status(), 200, `Login: ${email}`);
  await page.waitForURL(url => !url.pathname.startsWith('/login'));
  assert(new URL(page.url()).pathname.startsWith(rolePath), `Expected ${rolePath}, got ${page.url()}`);
  assert.equal(await page.locator('html').getAttribute('lang'), 'ar');
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
  const me = await json(page, 'me');
  assert.equal(me.email, email);
  return { page, context };
}

async function download(page, fileId, expected) {
  const result = await page.evaluate(async id => {
    const response = await fetch('/api/wasl/files/' + id + '/content');
    return { status: response.status, bytes: Array.from(new Uint8Array(await response.arrayBuffer())) };
  }, fileId);
  assert.equal(result.status, 200, `Download ${fileId}`);
  assert(Buffer.from(result.bytes).equals(expected), `Downloaded bytes differ from source ${fileId}`);
}

async function run() {
  mkdirSync(artifact, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    const platform = await login(browser, 'demo.platform@wasl.local', '/admin');
    await visit(platform.page, '/admin', 'platform-dashboard', 'مدرسة الزيتون');
    await visit(platform.page, '/admin/schools', 'platform-schools', 'مدرسة الزيتون');
    await visit(platform.page, '/admin/schools/' + id(1), 'platform-school-main', 'مدرسة الزيتون');
    await visit(platform.page, '/admin/schools/' + id(2), 'platform-school-practice', 'مدرسة الربيع');
    const arabic = await json(platform.page, 'admin/schools?search=' + encodeURIComponent('الزيتون'));
    const english = await json(platform.page, 'admin/schools?search=Olive');
    const inactive = await json(platform.page, 'admin/schools?active=false');
    assert.equal(demoRows(await json(platform.page, 'admin/schools?limit=100')).length, 4,
      'The second seed run must leave exactly four demo schools.');
    assert(arabic.items.some(s => s.id === id(1)) && english.items.some(s => s.id === id(1)));
    assert(inactive.items.some(s => s.id === id(4)));
    const main = await json(platform.page, 'admin/schools/' + id(1));
    assert(main.teacherCount >= 2 && main.studentCount >= 8);
    console.log('PASS Platform Admin dashboard, schools, Arabic/English search, status, details');
    await platform.context.close();

    const school = await login(browser, 'demo.school@wasl.local', '/school');
    for (const [route, label, expected] of [
      ['/school/dashboard', 'school-dashboard', 'مدرسة'],
      ['/school/teachers', 'school-teachers', 'سمر الخطيب'],
      ['/school/students', 'school-students', 'ليان الخطيب'],
      ['/school/parents', 'school-parents', 'نسرين الخطيب'],
      ['/school/years', 'school-years', '2026'],
      ['/school/semesters', 'school-semesters', 'الفصل الأول'],
      ['/school/grades', 'school-grades', 'الصف السابع'],
      ['/school/sections', 'school-sections', null],
      ['/school/subjects', 'school-subjects', 'الرياضيات'],
      ['/school/assignments', 'school-assignments', 'الرياضيات'],
      ['/school/enrollments', 'school-enrollments', null],
      ['/school/links', 'school-family-links', 'الخطيب'],
      ['/school/timetable', 'school-timetable', 'إضافة حصة'],
      ['/school/alerts', 'school-support-alerts', 'لا توجد تنبيهات.'],
      ['/school/announcements', 'school-announcements', 'موعد لقاء'],
      ['/school/notifications', 'school-notifications', null],
      ['/school/memberships', 'school-memberships', null],
      ['/school/profile', 'school-profile', 'هدى النجار'],
    ]) await visit(school.page, route, label, expected);
    const years = await json(school.page, 'academic-years');
    assert(years.items.some(y => y.id === id(300) && !y.archived));
    assert(years.items.some(y => y.id === id(301) && y.archived));
    const semesters = await json(school.page, 'semesters');
    assert(semesters.items.some(s => s.academicYearId === id(300) &&
      new Date(s.startDate) <= new Date() && new Date() <= new Date(s.endDate).getTime() + 86400000));
    const links = await json(school.page, 'parent-links');
    assert(links.items.some(l => l.id === id(450) && l.status === 'VERIFIED'));
    assert(links.items.some(l => l.id === id(451) && l.status === 'PENDING'));
    for (const [route, count] of [
      ['academic-years', 2], ['semesters', 3], ['grades', 2], ['sections', 4],
      ['subjects', 3], ['section-subjects', 4], ['enrollments', 8],
      ['parent-links', 3], ['announcements', 6],
    ]) assert.equal(demoRows(await json(school.page, route + '?limit=100')).length, count,
      `The second seed run duplicated ${route}.`);
    const schoolNotices = await json(school.page, 'notifications?read=all');
    assert(schoolNotices.items.some(n => n.id === id(950) && !n.readAt));
    assert(schoolNotices.items.some(n => n.id === id(951) && n.readAt));
    console.log('PASS School Admin dashboard, people, academics, assignments, links, communications');
    await school.context.close();

    const teacher = await login(browser, 'demo.teacher@wasl.local', '/teacher');
    for (const [route, label, expected] of [
      ['/teacher/dashboard', 'teacher-dashboard', 'واجب'],
      ['/teacher/classes', 'teacher-classes', 'الرياضيات'],
      ['/teacher/classes/' + id(350), 'teacher-roster', 'ليان الخطيب'],
      ['/teacher/timetable', 'teacher-timetable', 'لا توجد حصص بعد.'],
      ['/teacher/units', 'teacher-units', 'الكسور'],
      ['/teacher/lessons', 'teacher-lessons', 'جمع الكسور'],
      ['/teacher/resources', 'teacher-resources', 'ورقة عمل'],
      ['/teacher/banks', 'teacher-banks', 'بنك أسئلة الكسور'],
      ['/teacher/questions', 'teacher-questions', 'ما ناتج'],
      ['/teacher/assessments', 'teacher-assessments', 'مسودة مراجعة'],
      ['/teacher/assessments/' + id(702), 'teacher-assessment-ungraded', 'تسليم ينتظر التصحيح'],
      ['/teacher/assessments/' + id(703), 'teacher-assessment-pending-release', 'نتيجة مصححة'],
      ['/teacher/assessments/' + id(704), 'teacher-assessment-released', 'نتيجة منشورة'],
      ['/teacher/submissions?assessment=' + id(702), 'teacher-submissions', 'ليان الخطيب'],
      ['/teacher/submissions/' + id(800), 'teacher-submission-attachment', 'ليان الخطيب'],
      ['/teacher/gradebook?assessment=' + id(703), 'teacher-gradebook', 'أحمد منصور'],
      ['/teacher/announcements', 'teacher-announcements', 'مراجعة الكسور'],
      ['/teacher/notifications', 'teacher-notifications', null],
      ['/teacher/profile', 'teacher-profile', 'سمر الخطيب'],
    ]) await visit(teacher.page, route, label, expected);
    await visit(teacher.page, '/teacher/skills', 'teacher-skills', 'اختر شعبة للمتابعة.');
    await teacher.page.getByLabel('الشعبة والمادة').selectOption(id(350));
    await teacher.page.getByText('لا توجد مهارات لهذه المادة بعد.').first().waitFor();
    const classes = await json(teacher.page, 'teacher/classes');
    assert(classes.items.length >= 3);
    const roster = await json(teacher.page, 'teacher/classes/' + id(350) + '/roster');
    assert(roster.items.length >= 4);
    const assessments = await json(teacher.page, 'assessments');
    for (const [route, count] of [
      ['teacher/classes', 3], ['units', 3], ['lessons', 4], ['resources', 2],
      ['question-banks', 2], ['assessments', 5],
    ]) assert.equal(demoRows(await json(teacher.page, route + '?limit=100')).length, count,
      `The second seed run duplicated ${route}.`);
    for (const status of ['DRAFT', 'OPEN', 'GRADING', 'RESULTS_RELEASED'])
      assert(assessments.items.some(a => a.status === status), `Missing ${status}`);
    assert(assessments.items.some(a => a.id === id(703) && a.status === 'GRADING' && !a.resultsReleasedAt));
    assert(assessments.items.some(a => a.id === id(704) && a.status === 'RESULTS_RELEASED' && a.resultsReleasedAt));
    const ungraded = await json(teacher.page, 'assessments/' + id(702) + '/submissions');
    assert(ungraded.items.some(s => s.id === id(800) && s.status === 'SUBMITTED'));
    const graded = await json(teacher.page, 'assessments/' + id(703) + '/submissions');
    assert(graded.items.some(s => s.id === id(801) && s.status === 'GRADED'));
    const teacherNotices = await json(teacher.page, 'notifications?read=all');
    assert(teacherNotices.items.some(n => n.id === id(952) && !n.readAt));
    assert(teacherNotices.items.some(n => n.id === id(953) && n.readAt));
    await download(teacher.page, id(900), fixture('lesson-resource.txt'));
    await download(teacher.page, id(901), fixture('student-submission.txt'));
    console.log('PASS Teacher classes, roster, learning, assessment states, communications, both byte-identical downloads');
    await teacher.context.close();
  } finally { await browser.close(); }
  console.log('Screenshots: ' + artifact);
}

run().catch(error => { console.error(error); process.exitCode = 1; });
