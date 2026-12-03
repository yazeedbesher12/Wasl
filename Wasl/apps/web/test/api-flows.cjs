const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdtemp, rm, mkdir } = require('node:fs/promises');
const path = require('node:path');
const net = require('node:net');
const { chromium } = require('playwright');
const { verifySchoolAdmin } = require('./school-admin-flows.cjs');
const { reviewTeacherWorkspace } = require('./teacher-flows.cjs');
const root = path.resolve(__dirname, '../../..');
const password = randomBytes(20).toString('base64url');
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const processes = [];
const browsers = [];
const pages = [];
let logs = '';
let temporary;
async function port() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const value = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return value;
}
function start(file, args, cwd, env) {
  const child = spawn(process.execPath, [file, ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  processes.push(child);
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (bytes) => {
      logs = (logs + bytes.toString()).slice(-18000);
    });
  return child;
}
async function ready(url) {
  for (let i = 0; i < 240; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('Server did not become ready: ' + url);
}
const testPdf = Buffer.from('%PDF-1.7\nFictional integration document\n%%EOF\n');
const sessionSelector = 'wasl-session-slot';
const isCredential = (cookie) => cookie.name.startsWith('wasl.');

function browserJson(page, route, data) {
  return page.evaluate(async ({ route, data }) => {
    const response = await fetch('/api/wasl/' + route, data === undefined ? undefined : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }, { route, data });
}

async function openSessionDriver(browser, origin) {
  const context = await browser.newContext();
  const page = await context.newPage();
  pages.push(page);
  const url = origin + '/__wasl_session_test__';
  // The restored parent lessons page can issue its own school switch. This
  // inert document gives the test one caller while retaining Chromium's
  // actual origin, Set-Cookie processing and authenticated HTTP requests.
  await page.route(url, (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Wasl session test</title>',
  }));
  await page.goto(url);
  return { context, page };
}

async function selectedSession(context, origin, production) {
  const cookies = await context.cookies();
  const selector = cookies.find((cookie) => cookie.name === sessionSelector);
  assert.ok(selector?.value, 'A session selector was issued');
  const access = cookies.find((cookie) => cookie.name === 'wasl.access.' + selector.value);
  const refresh = cookies.find((cookie) => cookie.name === 'wasl.refresh.' + selector.value);
  assert.ok(access?.value && refresh?.value, 'Both selected credentials were issued');
  assert.equal(cookies.filter(isCredential).length, 2, 'Only the selected slot has credentials');
  for (const cookie of [selector, access, refresh]) {
    assert.ok(cookie.path === '/' && cookie.domain === new URL(origin).hostname &&
      cookie.httpOnly && cookie.secure === production && cookie.sameSite === 'Lax',
    'Session cookies have the expected scope and security attributes');
  }
  return { slot: selector.value, refreshToken: refresh.value };
}

async function main() {
  const production = process.env.WASL_TEST_WEB_PRODUCTION === '1';
  temporary = await mkdtemp(path.join(require('node:os').tmpdir(), 'wasl-web-test-'));
  const apiPort = await port(),
    webPort = await port();
  const base = `http://127.0.0.1:${webPort}`;
  const upstream = `http://127.0.0.1:${apiPort}/api/v1`;
  start(
    path.join(root, 'node_modules/ts-node/dist/bin.js'),
    ['--transpile-only', 'src/memory-main.ts'],
    path.join(root, 'apps/api'),
    {
      NODE_ENV: 'test',
      WASL_STORAGE_DRIVER: 'memory',
      WASL_FILE_STORAGE_DRIVER: 'local',
      WASL_FILES_DIR: path.join(temporary, 'files'),
      WASL_DEV_PASSWORD: password,
      JWT_ACCESS_SECRET: randomBytes(40).toString('hex'),
      JWT_REFRESH_SECRET: randomBytes(40).toString('hex'),
      API_PORT: String(apiPort),
      CORS_ORIGINS: base,
    },
  );
  start(
    path.join(root, 'node_modules/next/dist/bin/next'),
    [production ? 'start' : 'dev', '-H', '127.0.0.1', '-p', String(webPort)],
    path.join(root, 'apps/web'),
    {
      NODE_ENV: production ? 'production' : 'development',
      WASL_API_URL: upstream,
      WASL_WEB_ORIGIN: base,
      WASL_WEB_SESSION_MODE: 'single-instance',
      NEXT_TELEMETRY_DISABLED: '1',
    },
  );
  await Promise.all([ready(upstream + '/health/ready'), ready(base + '/login')]);
  const anonymous = await fetch(base + '/api/wasl/me');
  assert.equal(anonymous.status, 401);
  const launch = () =>
    chromium.launch({
      headless: true,
      ...(process.env.WASL_CHROMIUM_EXECUTABLE
        ? { executablePath: process.env.WASL_CHROMIUM_EXECUTABLE }
        : {}),
      args: JSON.parse(process.env.WASL_CHROMIUM_ARGS || '[]').filter(
        (a) => a !== '--disable-web-security',
      ),
    });
  async function verifyParentSession(checkProcessIsolation) {
    const browser = await launch();
    browsers.push(browser);
    const { context, page } = await openSessionDriver(browser, base);
    let switches = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url() === base + '/api/wasl/auth/switch-school') switches++;
    });
    const credentials = { email: 'parent@wasl.test', password };
    assert.equal((await browserJson(page, 'auth/login', credentials)).status, 200);
    const beforeSwitch = await browserJson(page, 'me');
    assert.equal(beforeSwitch.status, 200);
    assert.equal(beforeSwitch.body.activeRole, 'PARENT');
    assert.equal(beforeSwitch.body.activeSchoolId, id(1));
    const initial = await selectedSession(context, base, production);
    const targetSchool = id(2);
    const switched = await browserJson(page, 'auth/switch-school', { schoolId: targetSchool, role: 'PARENT' });
    assert.equal(switched.status, 200);
    assert.ok(switched.body?.ok === true && Object.keys(switched.body).length === 1,
      'Switch returns the token-free acknowledgement');
    const afterSwitch = await browserJson(page, 'me');
    assert.equal(afterSwitch.status, 200);
    assert.equal(afterSwitch.body.activeSchoolId, targetSchool);
    const current = await selectedSession(context, base, production);
    assert.ok(current.slot !== initial.slot, 'Switch replaces the session selector');
    const signedOut = await browserJson(page, 'auth/logout', {});
    assert.equal(signedOut.status, 200);
    assert.equal((await context.cookies()).filter(isCredential).length, 0, 'Logout clears every credential cookie');
    assert.equal((await browserJson(page, 'me')).status, 401);
    assert.equal(switches, 1, 'Only the test issues a school switch');
    for (const { refreshToken } of [initial, current]) {
      const refresh = await fetch(upstream + '/auth/refresh', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      assert.equal(refresh.status, 401, 'Logout revokes both ends of the switched family');
    }
    console.log('PASS web school switch and logout revoke the original server session');
    if (!checkProcessIsolation) {
      await browser.close();
      return;
    }

    const secondPort = await port();
    const secondBase = `http://127.0.0.1:${secondPort}`;
    const bootSecond = () => start(
      path.join(root, 'node_modules/next/dist/bin/next'),
      ['start', '-H', '127.0.0.1', '-p', String(secondPort)],
      path.join(root, 'apps/web'),
      { NODE_ENV: 'production', WASL_API_URL: upstream, WASL_WEB_ORIGIN: secondBase,
        WASL_WEB_SESSION_MODE: 'single-instance', NEXT_TELEMETRY_DISABLED: '1' },
    );
    const cookieHeader = (cookies) => cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    assert.equal((await browserJson(page, 'auth/login', credentials)).status, 200);
    const primaryCookie = cookieHeader(await context.cookies());
    const second = bootSecond();
    await ready(secondBase + '/login');
    const me = (url, cookie) => fetch(url + '/api/wasl/me', { headers: { Cookie: cookie } });
    assert.equal((await me(secondBase, primaryCookie)).status, 401);
    assert.equal((await me(base, primaryCookie)).status, 200);
    const secondary = await openSessionDriver(browser, secondBase);
    assert.equal((await browserJson(secondary.page, 'auth/login', credentials)).status, 200);
    const secondaryCookie = cookieHeader(await secondary.context.cookies());
    await secondary.context.close();
    assert.equal((await me(secondBase, secondaryCookie)).status, 200);
    const stopped = new Promise((resolve) => second.once('exit', resolve));
    second.kill('SIGTERM');
    await stopped;
    bootSecond();
    await ready(secondBase + '/login');
    assert.equal((await me(secondBase, secondaryCookie)).status, 401);
    console.log('PASS isolated production instances and restart reject sessions from a different process');
    await browser.close();
  }
  if (process.argv.includes('--parent-session-only')) {
    await verifyParentSession(false);
    return;
  }
  let active;
  async function pause() {
    if (!active) return;
    active.state = await active.context.storageState();
    active.url = active.page.url();
    await active.instance.close();
    active = undefined;
  }
  async function activate(person) {
    if (active === person) return;
    await pause();
    person.instance = await launch();
    browsers.push(person.instance);
    person.context = await person.instance.newContext({
      viewport: { width: person.width, height: 900 },
      ...(person.state ? { storageState: person.state } : {}),
    });
    person.page = await person.context.newPage();
    pages.push(person.page);
    const page = person.page;
    page.on('pageerror', (e) => console.error('PAGE ERROR: ' + e.message));
    page.setDefaultTimeout(30000);
    page.on('dialog', (d) => d.accept());
    active = person;
    if (person.url && person.url !== 'about:blank') await page.goto(person.url);
  }
  async function signIn(email, width = 1280) {
    console.log('RUN sign in ' + email.split('@')[0]);
    const person = { email, width };
    await activate(person);
    const { page } = person;
    await page.goto(base + '/login');
    assert.equal(await page.locator('html').getAttribute('lang'), 'ar');
    assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await page.locator('input[name=email]').fill(email);
    await page.locator('input[name=password]').fill(password);
    const login = page.waitForResponse(
      (r) => r.url().endsWith('/api/wasl/auth/login') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const loginResult = await login;
    assert(loginResult.ok(), 'Login: ' + loginResult.status());
    await page.waitForURL((url) => !url.pathname.startsWith('/login'));
    await page.getByRole('heading', { level: 1 }).waitFor();
    const me = await page.evaluate(async () => {
      const response = await fetch('/api/wasl/me');
      return { status: response.status, email: (await response.json()).email };
    });
    assert.equal(me.status, 200);
    assert.equal(me.email, email);
    return person;
  }
  async function save(page, fields) {
    for (const [key, val] of Object.entries(fields)) {
      const locator = page.locator(`[name="${key}"]`);
      if (await locator.evaluate((el) => el.tagName === 'SELECT')) await locator.selectOption(val);
      else await locator.fill(String(val));
    }
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForURL(
      (url) => !url.pathname.endsWith('/new') && !url.pathname.endsWith('/edit'),
    );
  }
  async function confirmTeacher(page, action) {
    await page.getByRole('button', { name: action, exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: action, exact: true }).click();
  }
  const recordId = (page) => new URL(page.url()).pathname.split('/').pop();
  if (process.argv.includes('--school-admin-only')) {
    const admin = await signIn('admin1@wasl.test');
    await verifySchoolAdmin(admin.page, base, { artifactRoot: process.env.WASL_TEST_ARTIFACTS });
    return;
  }
  const teacher = await signIn('teacher1@wasl.test');
  const student = await signIn('student1@wasl.test', 390);
  const parent = await signIn('parent@wasl.test');
  const admin = await signIn('admin1@wasl.test');
  const platform = await signIn('platform@wasl.test');
  console.log('PASS real login and role routing for five roles');
  await activate(student);
  await student.page.locator('html[lang="en"][dir="ltr"]').waitFor({ state: 'attached' });
  await student.page.getByRole('button', { name: 'عربي', exact: true }).click();
  await student.page.locator('html[lang="ar"][dir="rtl"]').waitFor({ state: 'attached' });
  await student.page.getByRole('button', { name: 'English', exact: true }).click();
  await student.page.locator('html[lang="en"][dir="ltr"]').waitFor({ state: 'attached' });
  await student.page
    .getByRole('combobox', { name: 'Navigate', exact: true })
    .selectOption('lessons');
  await student.page.waitForURL('**/student/lessons');
  await student.page.getByText('Introduction', { exact: true }).waitFor();
  console.log('PASS responsive web navigation at phone width');
  await activate(teacher);
  const cookies = await teacher.context.cookies();
  const teacherSlot = cookies.find(c => c.name === 'wasl-session-slot')?.value;
  assert.ok(teacherSlot);
  for (const name of ['wasl.access.' + teacherSlot, 'wasl.refresh.' + teacherSlot, 'wasl-session-slot']) {
    const cookie = cookies.find((c) => c.name === name);
    assert(cookie?.httpOnly);
    assert.equal(cookie.sameSite, 'Lax');
    if (production) assert.equal(cookie.secure, true, `${name} must be Secure in production`);
  }
  const csrf = await teacher.context.request.post(base + '/api/wasl/auth/switch-school', {
    headers: {
      Origin: 'https://outside.example',
      Cookie: cookies.filter((c) => c.name.startsWith('wasl.')).map((c) => `${c.name}=${c.value}`).join('; '),
    },
    data: { schoolId: id(1), role: 'TEACHER' },
  });
  assert.equal(csrf.status(), 403);
  const loginCheck = await teacher.page.evaluate(async (password) => {
    const response = await fetch('/api/wasl/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'teacher1@wasl.test', password }),
    });
    const body = await response.json();
    return { status: response.status, hasTokens: 'accessToken' in body || 'refreshToken' in body };
  }, password);
  assert.equal(loginCheck.status, 200);
  assert.equal(loginCheck.hasTokens, false);
  const loginSlot = (await teacher.context.cookies()).find(c => c.name === 'wasl-session-slot')?.value;
  assert.ok(loginSlot);
  await teacher.context.clearCookies({ name: 'wasl.access.' + loginSlot });
  await activate(teacher);
  await teacher.page.goto(base + '/teacher/lessons');
  await teacher.page.getByRole('heading', { name: 'Lessons', exact: true }).waitFor();
  await teacher.page.getByRole('link', { name: 'View', exact: true }).first().waitFor();
  assert((await teacher.context.cookies()).find((c) => c.name === 'wasl.access.' + loginSlot));
  console.log('PASS HttpOnly session cookies, CSRF rejection, token redaction and refresh');
  await teacher.page.evaluate(() =>
    localStorage.setItem('wasl.platform-demo.v1', 'preserve-this-existing-demo-document'),
  );
  await teacher.page.goto(base + '/teacher/classes');
  await teacher.page.getByRole('link', { name: 'Mathematics', exact: true }).click();
  await teacher.page.locator('#roster').getByText('آدم خليل', { exact: true }).waitFor();
  await teacher.page.getByRole('link', { name: 'Add unit', exact: true }).click();
  await save(teacher.page, {
    title: 'وحدة التكامل التعليمي', order: '3',
  });
  const unitId = recordId(teacher.page);
  await teacher.page.goto(base + '/teacher/lessons/new?unitId=' + unitId);
  await save(teacher.page, { title: 'الدرس التطبيقي في الرياضيات', body: 'نشاط صفّي يستخدم موارد التعلّم.', order: '1' });
  const lessonId = recordId(teacher.page);
  await teacher.page.getByRole('link', { name: 'Edit', exact: true }).click();
  await save(teacher.page, { body: 'نشاط دراسي منشور بعد المراجعة.' });
  await teacher.page.goto(base + '/teacher/banks/new');
  await save(teacher.page, { name: 'بنك أسئلة الرياضيات التطبيقية', subjectId: id(404) });
  const bankId = recordId(teacher.page);
  await teacher.page.getByRole('link', { name: 'Edit', exact: true }).click();
  await save(teacher.page, { name: 'بنك الرياضيات للتقييم' });
  console.log('PASS teacher class and roster, contextual unit, lesson editing and question bank editing');
  await activate(teacher);
  await teacher.page.goto(base + '/teacher/questions/new');
  await save(teacher.page, {
    questionBankId: id(701),
    text: 'Explain the real API integration',
    type: 'ESSAY',
    points: '5',
  });
  const questionId = recordId(teacher.page);
  await teacher.page.goto(base + '/teacher/questions/new?bank=' + id(701));
  await save(teacher.page, { text: 'Attach your completed worksheet', type: 'FILE_UPLOAD', points: '2' });
  const fileQuestionId = recordId(teacher.page);
  await activate(teacher);
  await teacher.page.goto(base + '/teacher/assessments/new');
  await save(teacher.page, {
    title: 'Connected integration assessment',
    sectionSubjectId: id(405),
    type: 'ASSIGNMENT',
    instructions: 'Answer using the real API.',
  });
  const assessmentId = recordId(teacher.page);
  await teacher.page
    .locator('.learning-row')
    .filter({ hasText: 'Explain the real API integration' })
    .getByRole('button', { name: 'Add question', exact: true })
    .click();
  await teacher.page.locator('.learning-row').filter({ hasText: 'Attach your completed worksheet' })
    .getByRole('button', { name: 'Add question', exact: true }).click();
  await teacher.page
    .getByRole('button', { name: 'Save assessment questions', exact: true })
    .click();
  await teacher.page.getByRole('button', { name: 'Publish', exact: true }).waitFor();
  await confirmTeacher(teacher.page, 'Publish');
  await teacher.page.getByText('Open', { exact: true }).waitFor();
  console.log(
    'PASS teacher question creation, assessment authoring, question selection and publication',
  );
  await activate(student);
  await student.page.goto(base + '/student/tasks/' + assessmentId);
  const answer = student.page.locator(`textarea[name="answer-${questionId}"]`);
  await answer.fill('My saved API answer');
  await student.page.locator('input[type=file]').setInputFiles({ name: 'student-worksheet.pdf', mimeType: 'application/pdf', buffer: testPdf });
  await student.page.getByRole('button', { name: 'student-worksheet.pdf', exact: true }).waitFor();
  await student.page.getByRole('button', { name: 'Save answer draft', exact: true }).click();
  await student.page.getByText('Saved.', { exact: true }).waitFor();
  await activate(student);
  await student.page.reload();
  // The form appears before the submission request has populated the saved draft.
  await student.page.getByRole('button', { name: 'Save answer draft', exact: true }).waitFor();
  assert.equal(
    await student.page.locator(`textarea[name="answer-${questionId}"]`).inputValue(),
    'My saved API answer',
  );
  await student.page.getByRole('button', { name: 'Submit final', exact: true }).click();
  await student.page.getByText('Your answers were submitted.', { exact: true }).waitFor();
  await student.page.getByRole('link', { name: 'View submission receipt', exact: true }).click();
  await student.page.waitForURL('**/student/submissions/*');
  const submissionId = student.page.url().split('/').pop();
  await student.page.getByText('Result not released yet.', { exact: false }).waitFor();
  console.log('PASS student draft save/resume, final submission and hidden unreleased result');
  await activate(teacher);
  await teacher.page.goto(base + '/teacher/notifications?read=unread');
  await teacher.page.getByRole('link', { name: 'Submission received', exact: true }).first().click();
  await teacher.page.getByRole('link', { name: 'Open related record', exact: true }).waitFor();
  const notificationId = recordId(teacher.page);
  await teacher.page.getByRole('button', { name: 'Mark as read', exact: true }).click();
  await teacher.page.getByText('Read', { exact: true }).waitFor();
  await teacher.page.goto(base + '/teacher/assessments/' + assessmentId);
  await confirmTeacher(teacher.page, 'Close');
  await teacher.page.getByText('Closed', { exact: true }).waitFor();
  await activate(teacher);
  await teacher.page.goto(base + '/teacher/submissions/' + submissionId);
  const attachment = teacher.page.waitForEvent('download');
  await teacher.page.getByRole('button', { name: 'Download answer file', exact: true }).click();
  assert.deepEqual(await require('node:fs/promises').readFile(await (await attachment).path()), testPdf);
  await teacher.page.locator(`input[name="score-${questionId}"]`).fill('4');
  await teacher.page.locator(`input[name="score-${fileQuestionId}"]`).fill('2');
  await teacher.page
    .getByLabel('Feedback for the student')
    .fill('Reviewed through the connected UI.');
  await teacher.page.getByRole('button', { name: 'Save grading', exact: true }).click();
  await teacher.page.getByText('Changes saved.', { exact: true }).waitFor();
  await activate(student);
  await student.page.reload();
  await student.page.getByText('Result not released yet.', { exact: false }).waitFor();
  await activate(teacher);
  await teacher.page.goto(base + '/teacher/assessments/' + assessmentId);
  await confirmTeacher(teacher.page, 'Release results');
  await teacher.page.getByText('Results released', { exact: true }).waitFor();
  await activate(student);
  await student.page.goto(base + '/student/results');
  // Students see records as cards; other roles as table rows.
  await student.page
    .locator('tr, article.record-card')
    .filter({ hasText: 'Connected integration assessment' })
    .waitFor();
  await activate(parent);
  await parent.page.bringToFront();
  await activate(parent);
  await parent.page.goto(base + `/parent/results?child=${id(112)}&school=${id(1)}`);
  await parent.page.locator('tr').filter({ hasText: 'Connected integration assessment' }).waitFor();
  console.log('PASS teacher grading and explicit result release to student and verified parent');
  await parent.page.goto(base + `/parent/lessons?child=${id(122)}&school=${id(2)}`);
  await parent.page.getByText('Introduction', { exact: true }).waitFor();
  assert.equal(await parent.page.getByText('Teacher draft', { exact: true }).count(), 0);
  console.log('PASS verified parent learning across schools and draft exclusion');
  await activate(teacher);
  await teacher.page.goto(base + '/teacher/resources/new');
  await teacher.page.locator('[name=title]').fill('Connected worksheet');
  await teacher.page.locator('[name=lessonId]').selectOption(lessonId);
  await teacher.page.locator('[name=type]').selectOption('FILE');
  await teacher.page
    .locator('input[type=file]')
    .setInputFiles({ name: 'worksheet.pdf', mimeType: 'application/pdf', buffer: testPdf });
  await teacher.page.getByRole('button', { name: 'Save', exact: true }).click();
  await teacher.page.waitForURL((url) => !url.pathname.endsWith('/new'));
  const resourceId = recordId(teacher.page);
  const teacherDownload = teacher.page.waitForEvent('download');
  await teacher.page.getByRole('button', { name: 'Download file', exact: true }).click();
  assert.deepEqual(await require('node:fs/promises').readFile(await (await teacherDownload).path()), testPdf);
  await activate(teacher);
  await teacher.page.goto(base + '/teacher/lessons/' + lessonId);
  await confirmTeacher(teacher.page, 'Publish');
  await teacher.page.getByText('Published', { exact: true }).waitFor();
  await activate(student);
  await student.page.goto(base + '/student/resources/' + resourceId);
  const downloaded = student.page.waitForEvent('download');
  const downloadResponse = student.page.waitForResponse(
    (response) => /\/api\/wasl\/files\/[^/]+\/content$/.test(response.url()),
  );
  await student.page.getByRole('button', { name: 'Download file', exact: true }).click();
  const headers = (await downloadResponse).headers();
  assert.equal(headers['cache-control'], 'private, no-store');
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.match(headers['content-disposition'], /^attachment;/i);
  const download = await downloaded;
  const file = await download.path();
  assert.deepEqual(await require('node:fs/promises').readFile(file), testPdf);
  console.log('PASS multipart lesson upload, publication and authorized binary download');
  await activate(teacher);
  await teacher.page.goto(base + '/teacher/announcements/new');
  await save(teacher.page, {
    title: 'Connected class announcement',
    body: 'Real published content',
    sectionSubjectId: id(405),
  });
  const announcementId = recordId(teacher.page);
  await confirmTeacher(teacher.page, 'Publish');
  await teacher.page.getByText('Published', { exact: true }).waitFor();
  await activate(student);
  await student.page.goto(base + '/student/announcements');
  await student.page.getByText('Connected class announcement', { exact: true }).waitFor();
  await activate(student);
  await student.page.goto(base + '/student/notifications');
  await student.page.getByRole('button', { name: 'Mark all read', exact: true }).click();
  await student.page.getByText('Saved.', { exact: true }).waitFor();
  console.log('PASS announcement publication and notification read state');
  const secondaryAdministrator = await signIn('admin2@wasl.test');
  assert.equal((await browserJson(secondaryAdministrator.page, 'memberships', {email:'teacher1@wasl.test',role:'TEACHER'})).status, 201);
  await activate(teacher);
  await reviewTeacherWorkspace(teacher.page, base, {
    classId:id(405), secondarySchool:id(2), unitId,lessonId,bankId,questionId,assessmentId,submissionId,resourceId,announcementId,notificationId,
    artifactRoot: process.env.WASL_TEST_ARTIFACTS && path.join(process.env.WASL_TEST_ARTIFACTS,'teacher'),
  });
  await activate(admin);
  await admin.page.goto(base + '/school/users/new');
  await save(admin.page, {
    fullName: 'Connected New Student',
    email: 'connected-new@wasl.test',
    password,
    role: 'STUDENT',
  });
  await admin.page.getByText('Connected New Student', { exact: true }).first().waitFor();
  await activate(admin);
  await admin.page.goto(base + '/school/years/new');
  await save(admin.page, {
    name: 'Connected next year',
    startDate: '2027-09-01',
    endDate: '2028-06-30',
  });
  await admin.page.getByText('Connected next year', { exact: true }).first().waitFor();
  await verifySchoolAdmin(admin.page, base);
  await activate(platform);
  const platformPage = platform.page;
  const arabicOnlyName = 'مدرسة وادي التين الأساسية ' + 'ع'.repeat(155);
  const longEnglishName = 'Wadi-Al-Tin-Basic-School-' + 'L'.repeat(155);
  await platformPage.getByRole('combobox', { name: 'Interface language' }).selectOption('ar');
  await platformPage.goto(base + '/admin/schools/new');
  await platformPage.getByRole('heading', { name: 'إنشاء مدرسة', exact: true }).waitFor();
  assert.equal(await platformPage.locator('input[name="nameAr"], input[name="nameEn"]').first().getAttribute('name'), 'nameAr');
  assert.equal(await platformPage.locator('select[name="locale"]').inputValue(), 'ar');
  await platformPage.locator('input[name="nameAr"]').fill(arabicOnlyName);
  await platformPage.getByRole('button', { name: 'حفظ', exact: true }).click();
  await platformPage.getByRole('heading', { name: arabicOnlyName, exact: true }).waitFor();
  const arabicSchool = new URL(platformPage.url()).pathname;
  const record = await browserJson(platformPage, arabicSchool.slice(1));
  assert.equal(record.body.nameEn, null);
  assert.equal(record.body.name, arabicOnlyName);
  await platformPage.getByRole('combobox', { name: 'لغة الواجهة' }).selectOption('en');
  await platformPage.getByRole('heading', { name: arabicOnlyName, exact: true }).waitFor();
  await platformPage.goto(base + arabicSchool + '/edit');
  await save(platformPage, { nameEn: longEnglishName });
  await platformPage.getByRole('heading', { name: longEnglishName, exact: true }).waitFor();
  for (const [width, language] of [[1280, 'en'], [390, 'ar']]) {
    await platformPage.setViewportSize({ width, height: 844 });
    const languageControl = platformPage.locator('.platform-language select');
    await languageControl.selectOption(language);
    await platformPage.goto(base + '/admin/schools?search=' + encodeURIComponent('وادي التين'));
    const expectedName = language === 'ar' ? arabicOnlyName : longEnglishName;
    const nameLink = platformPage.getByRole('link', { name: expectedName, exact: true });
    const preview = nameLink.locator('.ds-clamped-text');
    assert.equal(await preview.textContent(), expectedName);
    assert.equal(await preview.evaluate(element => getComputedStyle(element).webkitLineClamp), '2');
    await platformPage.getByText(language === 'ar' ? 'مدرسة واحدة' : '1 school', { exact: true }).waitFor();
    if (language === 'en') {
      const positions = await platformPage.locator('.ds-actions-compact > .ds-button').evaluateAll(buttons =>
        buttons.map(button => button.getBoundingClientRect().top));
      assert.equal(positions.length, 3);
      assert.ok(positions.every(top => Math.abs(top - positions[0]) < 1), 'Desktop actions share one row');
    }
    await platformPage.getByRole('button', { name: language === 'ar' ? /^تعليق مدرسة وادي التين/ : /^Suspend Wadi-Al-Tin/ }).click();
    const confirmation = platformPage.getByRole('dialog');
    await confirmation.waitFor();
    const size = await confirmation.evaluate(element => ({ scroll: element.scrollWidth, width: element.clientWidth }));
    assert.ok(size.scroll <= size.width + 1, 'Long localized names wrap inside the suspension dialog');
    await confirmation.press('Escape');
    await confirmation.waitFor({ state: 'hidden' });
    await nameLink.click();
    await platformPage.getByRole('heading', { name: expectedName, exact: true }).waitFor();
    assert.equal(await platformPage.evaluate(() => window.scrollY), 0);
    await platformPage.getByRole('link', { name: language === 'ar' ? 'عرض اسم المدرسة كاملًا' : 'View full school name', exact: true }).click();
    await platformPage.waitForURL(url => url.hash === '#school-information');
    await platformPage.locator('#school-information').getByText(expectedName, { exact: true }).waitFor();
    assert.ok(await platformPage.evaluate(() =>
      document.getElementById('school-information').getBoundingClientRect().top >=
      document.querySelector('.ds-topbar').getBoundingClientRect().bottom - 1));
  }
  await platformPage.setViewportSize({ width: 1280, height: 844 });
  await platformPage.locator('.platform-language select').selectOption('en');
  await platform.page.goto(base + '/admin/schools/new');
  await save(platform.page, { nameEn: 'Connected school', nameAr: 'مدرسة متصلة', locale: 'en' });
  await platformPage.getByRole('heading', { name: 'Connected school', exact: true }).waitFor();
  const connectedPath = new URL(platformPage.url()).pathname;
  for (const nameAr of ['مدرسة السنديان الأساسية', 'مدرسة السنديان الثانوية']) {
    assert.equal((await browserJson(platformPage, 'admin/schools', { nameAr })).status, 201);
  }
  await platformPage.locator('.platform-language select').selectOption('ar');
  await platformPage.goto(base + '/admin/schools?search=' + encodeURIComponent('السنديان'));
  await platformPage.getByText('مدرستان', { exact: true }).waitFor();
  await platformPage.locator('.platform-language select').selectOption('en');
  await platformPage.goto(base + '/admin/schools?limit=5');
  await platformPage.setViewportSize({ width: 1280, height: 500 });
  const pagination = platformPage.getByRole('navigation', { name: 'School directory pages' });
  await pagination.getByRole('link', { name: 'Next', exact: true }).click();
  await platformPage.waitForURL(url => url.searchParams.get('page') === '2');
  await pagination.getByText(/Page 2 of/).waitFor();
  assert.equal(await platformPage.evaluate(() => window.scrollY), 0);
  await pagination.getByRole('link', { name: 'Previous', exact: true }).click();
  await pagination.getByText(/Page 1 of/).waitFor();
  await platformPage.setViewportSize({ width: 1280, height: 900 });
  await platformPage.goto(base + connectedPath);
  await platformPage.getByRole('heading', { name: 'Connected school', exact: true }).waitFor();
  const platformNavigation = platformPage.getByRole('navigation', { name: 'Main navigation' });
  assert.equal(await platformNavigation.getByRole('link', { name: 'Schools' }).getAttribute('aria-current'), 'page');
  await platformPage.getByRole('link', { name: 'Edit Connected school' }).click();
  await platformPage.getByRole('heading', { name: 'Edit school', exact: true }).waitFor();
  await platformPage.getByRole('link', { name: 'Cancel', exact: true }).click();
  await platformPage.getByRole('heading', { name: 'Connected school', exact: true }).waitFor();
  await platformPage.getByRole('button', { name: 'Suspend Connected school' }).click();
  await platformPage.getByRole('dialog').getByRole('button', { name: 'Suspend', exact: true }).click();
  await platformPage.getByRole('button', { name: 'Reactivate Connected school' }).click();
  await platformPage.getByRole('dialog').getByRole('button', { name: 'Reactivate', exact: true }).click();
  await platformPage.getByRole('button', { name: 'Suspend Connected school' }).waitFor();
  await platformPage.getByRole('link', { name: 'Back to schools' }).click();
  await platformPage.getByRole('searchbox', { name: 'Search schools' }).fill('مدرسة متصلة');
  await platformPage.getByRole('button', { name: 'Search', exact: true }).click();
  await platformPage.waitForURL((url) => url.searchParams.get('search') === 'مدرسة متصلة');
  await platformPage.getByRole('link', { name: 'Connected school', exact: true }).click();
  await platformPage.getByRole('heading', { name: 'Connected school', exact: true }).waitFor();
  await platformPage.goBack();
  assert.equal(new URL(platformPage.url()).searchParams.get('search'), 'مدرسة متصلة');
  await platformPage.getByRole('searchbox', { name: 'Search schools' }).fill('Connected school');
  await platformPage.getByRole('button', { name: 'Search', exact: true }).click();
  await platformPage.waitForURL((url) => url.searchParams.get('search') === 'Connected school');
  await platformPage.getByRole('link', { name: 'Connected school', exact: true }).waitFor();
  await platformNavigation.getByRole('link', { name: 'Account', exact: true }).click();
  await platformPage.getByRole('textbox', { name: 'Full name' }).fill('ليان ناصر');
  await platformPage.getByRole('combobox', { name: 'Preferred language' }).selectOption('en');
  await platformPage.getByRole('button', { name: 'Save', exact: true }).click();
  await platformPage.getByText('Profile saved.', { exact: true }).waitFor();
  const profile = (await browserJson(platformPage, 'me')).body;
  assert.equal(profile.fullName, 'ليان ناصر');
  assert.equal(profile.preferredLanguage, 'en');
  await platformPage.evaluate(() => localStorage.removeItem('wasl.locale'));
  await platformPage.reload();
  await platformPage.getByRole('heading', { name: 'Account', exact: true }).waitFor();
  assert.equal(await platformPage.locator('.ds-root').getAttribute('dir'), 'ltr');
  await platformPage.setViewportSize({ width: 390, height: 844 });
  await platformPage.getByRole('combobox', { name: 'Interface language' }).selectOption('ar');
  await platformPage.getByRole('button', { name: 'افتح قائمة التنقل' }).click();
  const drawer = platformPage.getByRole('dialog');
  await drawer.getByRole('link', { name: 'نظرة عامة' }).click();
  await platformPage.getByRole('heading', { name: 'نظرة عامة', exact: true }).waitFor();
  assert.equal(await drawer.count(), 0);
  assert.equal(await platformPage.locator('.ds-root').getAttribute('dir'), 'rtl');
  await platformPage.getByRole('combobox', { name: 'لغة الواجهة' }).selectOption('en');
  await platformPage.getByRole('link', { name: 'Connected school', exact: true }).click();
  await platformPage.getByRole('textbox', { name: 'Email address' }).fill('platform@wasl.test');
  await platformPage.getByRole('button', { name: 'Assign administrator' }).click();
  await platformPage.getByText('School administrator assigned.', { exact: true }).first().waitFor();
  await platformPage.locator('.ds-topbar').getByRole('link', { name: 'Account', exact: true }).click();
  const membership = platformPage.getByRole('option', { name: 'Connected school · School admin', exact: true });
  await membership.waitFor({ state: 'attached' });
  await platformPage.getByRole('combobox', { name: 'Access role' }).selectOption(await membership.getAttribute('value'));
  await platformPage.getByRole('button', { name: 'Switch workspace' }).click();
  await platformPage.waitForURL((url) => url.pathname === '/school/dashboard');
  assert.equal((await browserJson(platformPage, 'me')).body.activeRole, 'SCHOOL_ADMIN');
  console.log('PASS school account/academic creation and Platform Admin navigation, search, status, profile, RTL drawer and role switching');
  await activate(teacher);
  assert.equal(
    await teacher.page.evaluate(() => localStorage.getItem('wasl.platform-demo.v1')),
    'preserve-this-existing-demo-document',
  );
  await activate(student);
  await student.page.route('**/api/wasl/announcements?*', (r) =>
    r.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Unavailable' }),
    }),
  );
  await activate(student);
  await student.page.goto(base + '/student/announcements');
  await student.page
    .getByRole('alert')
    .filter({ hasText: 'Could not reach the service. Please retry.' })
    .waitFor();
  assert.equal(
    await student.page.getByText('Connected class announcement', { exact: true }).count(),
    0,
  );
  await student.page.waitForLoadState('networkidle');
  await student.page.getByRole('button', { name: 'Retry', exact: true }).waitFor();
  await student.page.unroute('**/api/wasl/announcements?*');
  await student.page.getByRole('button', { name: 'Retry', exact: true }).click();
  await student.page.getByText('Connected class announcement', { exact: true }).waitFor();
  await activate(teacher);
  await teacher.page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await teacher.page.waitForURL('**/login');
  assert(!(await teacher.context.cookies()).some((c) => c.name.startsWith('wasl.')));
  console.log(
    'PASS retry without fixture fallback, preservation of demo data, logout and session clearing',
  );
  await pause();
  await verifyParentSession(production);
  const out = process.env.WASL_TEST_ARTIFACTS;
  if (out) {
    await activate(student);
    await mkdir(out, { recursive: true });
    await student.page.screenshot({
      path: path.join(out, 'student-connected.png'),
      fullPage: true,
    });
  }
  await pause();
}
main()
  .catch(async (error) => {
    for (const p of pages.filter((p) => !p.isClosed()))
      console.error(
        'PAGE ' +
          p.url() +
          ' ' +
          (
            await p
              .locator('body')
              .innerText()
              .catch(() => '')
          ).slice(0, 1600),
      );
    console.error(String(error.stack || error).replaceAll(password, '[test-password]'));
    console.error(logs.replaceAll(password, '[test-password]').slice(-6500));
    process.exitCode = 1;
  })
  .finally(async () => {
    for (const b of browsers) await b.close();
    for (const p of processes) p.kill('SIGTERM');
    if (temporary) await rm(temporary, { recursive: true, force: true });
  });
