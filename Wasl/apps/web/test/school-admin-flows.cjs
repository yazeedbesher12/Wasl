
const assert = require('node:assert/strict');
const path = require('node:path');
const { mkdir, writeFile } = require('node:fs/promises');
const { randomBytes } = require('node:crypto');

async function verifySchoolAdmin(page, origin, { artifactRoot, secondarySchoolId } = {}) {
  const stamp = randomBytes(4).toString('hex');
  const strongPassword = randomBytes(24).toString('base64url');
  const email = role => role + '-' + stamp + '@wasl-review.test';
  const field = name => page.locator('[name="' + name + '"]');
  const heading = name => page.getByRole('heading', { name, level: 1, exact: true });
  const nav = () => page.getByRole('navigation', { name: 'School navigation' });
  const link = name => page.getByRole('link', { name, exact: true });
  const button = name => page.getByRole('button', { name, exact: true });
  const visit = route => page.goto(origin + '/school/' + route);
  const opened = async name => heading(name).waitFor();
  const mutationResponse = () => page.waitForResponse(response => {
    const path = new URL(response.url()).pathname;
    return path.startsWith('/api/wasl/') && !path.startsWith('/api/wasl/auth/') &&
      ['POST','PATCH'].includes(response.request().method());
  });
  const save = async (fields, dialog = false) => {
    for (const [name, value] of Object.entries(fields)) {
      const input = field(name);
      await input.waitFor();
      if (await input.evaluate(element => element.tagName === 'SELECT')) await input.selectOption(String(value));
      else await input.fill(String(value));
    }
    const response = mutationResponse();
    await button('Save').click();
    if (dialog) await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
    const saved = await response;
    assert.ok(saved.ok(), saved.request().method() + ' ' + new URL(saved.url()).pathname + ' returned ' + saved.status());
    await page.waitForURL(url => !/\/(?:edit|new)$/.test(url.pathname));
    return new URL(page.url()).pathname.split('/').at(-1);
  };
  const create = async (area, fields) => {
    await visit(area + '/new');
    return save(fields);
  };
  const update = async (area, id, values, dialog = false) => {
    await visit(area + '/' + id);
    await link('Edit').click();
    await page.waitForURL(url => url.pathname.endsWith('/edit'));
    await save(values, dialog);
  };
  const confirm = async title => {
    await page.getByRole('button', { name: new RegExp('^' + title) }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: title, exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
  };
  const visible = (value) => page.getByText(value, { exact: true }).first().waitFor();

  await visit('dashboard');
  await page.locator('.school-admin').waitFor();
  const language = page.locator('.school-header-actions select');
  await language.selectOption('en');
  await opened('Overview');
  await nav().locator('summary').filter({ hasText: 'Teacher affairs' }).click();
  await nav().getByRole('link', { name: 'Teachers', exact: true }).click();
  await opened('Teachers');
  assert.equal(await nav().getByRole('link', { name: 'Teachers', exact: true }).getAttribute('aria-current'), 'page');
  await page.getByRole('navigation', { name: 'Breadcrumbs' }).getByRole('link', { name: 'Overview' }).waitFor();
  console.log('PASS School Admin shell, active sidebar, and breadcrumbs');

  const teacherName = 'ريم ناصر أبو غوش – Reem ' + 'Al-Bireh '.repeat(11) + stamp;
  const studentName = 'آدم محمود أبو عيشة ' + 'القدومي '.repeat(12) + stamp;
  const parentName = 'سمر عادل أبو عيشة ' + stamp;
  const teacher = await create('teachers', { fullName: teacherName, email: email('teacher'), password: strongPassword });
  const student = await create('students', { fullName: studentName, email: email('student'), password: strongPassword });
  const parent = await create('parents', { fullName: parentName, email: email('parent'), password: strongPassword });
  await visit('memberships/new?role=TEACHER');
  const membership = await save({ email: email('parent') });
  await confirm('Disable access');
  await visible('Access disabled');
  await confirm('Enable access');
  await visible('Access enabled');
  console.log('PASS teacher, student and parent creation, existing identity grant and membership state changes');

  const year = await create('years', {
    name: 'السنة الدراسية 2028–2029 لبرنامج التعليم الأساسي ' + 'والعلوم التطبيقية '.repeat(5) + stamp,
    startDate: '2028-09-01', endDate: '2029-06-30',
  });
  await visit('years/' + year);
  const semesterAction = page.getByRole('link', { name: 'Add Semesters', exact: true });
  await semesterAction.click();
  await field('academicYearId').waitFor();
  assert.equal(await field('academicYearId').inputValue(), year);
  const semester = await save({ name: 'الفصل الدراسي الأول ' + stamp, startDate: '2028-09-01', endDate: '2029-01-31' });
  await update('semesters', semester, { endDate: '2029-01-30' });
  const takenLevels = await page.evaluate(async () => {
    const response = await fetch('/api/wasl/grades?limit=100');
    return (await response.json()).items.map(grade => grade.level);
  });
  const [gradeFixture, otherGradeFixture] = [
    {name:'الصف السابع الأساسي',level:7}, {name:'الصف الثامن الأساسي',level:8},
    {name:'الصف التاسع الأساسي',level:9}, {name:'الصف العاشر الأساسي',level:10},
  ].filter(grade => !takenLevels.includes(grade.level));
  const grade = await create('grades', { ...gradeFixture, name: gradeFixture.name + ' ' + stamp });
  const otherGrade = await create('grades', { ...otherGradeFixture, name: otherGradeFixture.name + ' ' + stamp });
  const section = await create('sections', { name: 'أ', gradeId: grade, academicYearId: year });
  await create('sections', { name: 'أ', gradeId: otherGrade, academicYearId: year });
  const subject = await create('subjects', { nameAr: 'العلوم والحياة ' + stamp, nameEn: 'Science and Life ' + stamp, code: 'SCI-07' });
  await update('subjects', subject, { code: 'SCI-07B' });
  await update('grades', grade, { level: gradeFixture.level });
  await update('sections', section, { name: 'أ' });
  await update('years', year, { endDate: '2029-07-01' });
  await confirm('Archive');
  await visible('Archived');
  await confirm('Restore');
  await visible('Open');
  console.log('PASS academic year, semester, grade, section and subject create/edit, contextual creation and year archive/restore');

  await visit('assignments/new');
  await field('sectionId').waitFor();
  const options = await field('sectionId').locator('option').allTextContents();
  assert.ok(options.some(option => option.includes(gradeFixture.name) && option.includes('2028–2029')));
  assert.ok(options.some(option => option.includes(otherGradeFixture.name) && option.includes('2028–2029')));
  const assignment = await save({ sectionId: section, subjectId: subject, teacherId: teacher });
  await update('assignments', assignment, { teacherId: '' });
  await visible('No teacher assigned');
  await update('assignments', assignment, { teacherId: teacher });
  await visible(teacherName);
  await visit('students/' + student);
  await page.getByRole('link', { name: 'Add Student enrollment', exact: true }).click();
  await field('studentId').waitFor();
  assert.equal(await field('studentId').inputValue(), student);
  const enrollment = await save({ sectionId: section });
  await visit('assignments/' + assignment);
  const roster = page.getByRole('table', { name: 'Student roster' }).or(page.locator('#roster table'));
  await roster.getByText(studentName, { exact: true }).waitFor();
  await update('enrollments', enrollment, { status: 'TRANSFERRED' }, true);
  await visible('Transferred');
  await update('enrollments', enrollment, { status: 'ACTIVE' }, true);
  await visible('Enrolled');
  console.log('PASS descriptive assignment selectors, teacher removal/reassignment, roster, contextual enrollment and status editing');

  await visit('dashboard');
  const overview = await page.evaluate(async () => (await fetch('/api/wasl/school/academic-overview')).json());
  const enrollmentMetric = page.locator('.ds-metric').filter({ hasText: 'Active enrollments' });
  await enrollmentMetric.waitFor();
  assert.equal(Number(await enrollmentMetric.locator('dd').innerText()), overview.counts.activeEnrollments);
  const dashboardAssignment = page.locator('main a[href="/school/assignments/' + assignment + '"]');
  await dashboardAssignment.click();
  await page.waitForURL(url => url.pathname.endsWith('/assignments/' + assignment));
  await page.locator('#roster').waitFor();
  console.log('PASS dashboard counts match the API and the assignment link reaches its roster');

  await visit('parents/' + parent);
  await page.getByRole('link', { name: 'Add Parent–student links', exact: true }).click();
  await field('parentId').waitFor();
  assert.equal(await field('parentId').inputValue(), parent);
  const relationship = await save({ studentId: student });
  await visible('Pending verification');
  await confirm('Reject request');
  await visible('Access denied');
  await confirm('Verify link');
  await visible('Verified');
  await confirm('Revoke access');
  await visible('Access denied');
  await confirm('Verify link');
  await visible('Verified');
  console.log('PASS parent linking, pending rejection, verification and revocation');

  const announcement = await create('announcements', { title: 'إعلان الأنشطة ' + stamp, body: 'تبدأ الأنشطة يوم الأحد.', sectionSubjectId: assignment });
  await update('announcements', announcement, { body: 'تبدأ أنشطة العلوم يوم الثلاثاء.' });
  await confirm('Publish');
  await visible('Published');
  await confirm('Archive');
  await visible('Archived');

  // Publish through a second authorized school member so that the first
  // administrator receives real events from the notification service.
  const publisherEmail = email('publisher');
  await create('users', { fullName:'نديم فراس النجار', email:publisherEmail, password:strongPassword, role:'SCHOOL_ADMIN' });
  const publisher = await page.context().browser().newContext();
  try {
    const author = await publisher.newPage();
    await author.goto(origin + '/login', { waitUntil: 'networkidle' });
    await author.locator('input[name=email]').fill(publisherEmail);
    await author.locator('input[name=password]').fill(strongPassword);
    await author.locator('form button.button').click();
    await author.waitForURL(url => url.pathname.startsWith('/school'));
    for (const title of ['النشاط المدرسي المقبل','استقبال أولياء الأمور']) {
      const posted = await author.evaluate(async title => {
        const draft = await fetch('/api/wasl/announcements', {
          method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ title, body:'إعلان تجريبي للمدرسة.' }),
        });
        if (!draft.ok) return draft.status;
        const record = await draft.json();
        return (await fetch('/api/wasl/announcements/' + record.id + '/publish', { method:'POST' })).status;
      },title);
      assert.ok(posted >= 200 && posted < 300);
    }
  } finally {
    await publisher.close();
  }
  await visit('notifications');
  await page.getByRole('link', { name: /^View New announcement/ }).first().click();
  await link('Open announcement').waitFor();
  const notificationId = new URL(page.url()).pathname.split('/').at(-1);
  await button('Mark as read').click();
  await visible('Read');
  await link('Back').click();
  await button('Mark all as read').click();
  await page.getByText('Unread notifications · 0', { exact: true }).waitFor();
  assert.ok(!await page.getByText('This record may no longer be available.', { exact: false }).count());
  console.log('PASS announcement draft/edit/publish/archive and notification preview, mark read, mark all');

  await visit('teachers');
  const search = field('search');
  await search.fill('Reem');
  await page.waitForURL(url => url.searchParams.get('search') === 'Reem');
  await page.waitForFunction(() => document.activeElement?.getAttribute('name') === 'search');
  await field('active').selectOption('true');
  await button('Apply filters').click();
  await page.waitForURL(url => url.searchParams.get('active') === 'true');
  await page.getByRole('link', { name: teacherName, exact: true }).click();
  await link('Back').click();
  await page.waitForURL(url => url.searchParams.get('active') === 'true' && url.searchParams.get('search') === 'Reem');
  await page.getByRole('link', { name: teacherName, exact: true }).click();
  await page.waitForURL(url => url.pathname === '/school/teachers/' + teacher);
  await page.goBack();
  await page.waitForURL(url => url.pathname === '/school/teachers' && url.searchParams.get('active') === 'true' && url.searchParams.get('search') === 'Reem');
  assert.equal(await search.inputValue(), 'Reem');

  // Fill a second page using only the authenticated endpoint in this fixture.
  const counts = await page.evaluate(async ({ stamp, password }) => {
    const states = [];
    for (let i = 0; i < 16; i++) {
      const response = await fetch('/api/wasl/users', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({
          role:'STUDENT', fullName:'طالب تجريبي ' + stamp + ' ' + i, password,
          email:'student-page-' + stamp + '-' + i + '@wasl-review.test',
        }),
      });
      states.push(response.status);
    }
    return states;
  }, { stamp, password:strongPassword });
  assert.ok(counts.every(status => status === 201), 'Pagination fixtures were created');
  await visit('students?search=' + encodeURIComponent('طالب تجريبي ' + stamp));
  await link('Next').click();
  await page.waitForURL(url => url.searchParams.get('page') === '2');
  await page.getByText('16–16 of 16 results', { exact:true }).waitFor();
  await page.getByRole('link', { name:/^View طالب تجريبي/ }).click();
  await link('Back').click();
  await page.waitForURL(url => url.searchParams.get('page') === '2' && url.searchParams.has('search'));
  await page.setViewportSize({ width: 390, height: 844 });
  await link('Previous').click();
  await page.waitForURL(url => url.pathname === '/school/students' && !url.searchParams.has('page'));
  await page.getByText('1–15 of 16 results', { exact:true }).waitFor();
  const lastStudent = page.getByRole('link', { name: /^View طالب تجريبي/ }).last();
  await lastStudent.scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(() => scrollY > 100), 'The list is scrolled before navigation');
  await lastStudent.click();
  await page.waitForURL(url => /\/school\/students\/[0-9a-f-]{36}$/.test(url.pathname));
  await page.waitForFunction(() => {
    const heading = document.querySelector('.ds-content h1');
    const header = document.querySelector('.ds-topbar');
    return heading && header && scrollY === 0 && heading.getBoundingClientRect().top >= header.getBoundingClientRect().bottom;
  });
  await page.goBack();
  await page.waitForURL(url => url.pathname === '/school/students' && url.searchParams.has('search'));
  await lastStudent.waitFor();
  await page.setViewportSize({ width: 1440, height: 900 });
  console.log('PASS Arabic and English search, focus, filters, pagination, browser Back and sticky header clearance');

  await visit('settings');
  await opened('My account');
  const updatedName = 'ليان عبد الرحمن أبو خليل – Administration ' + stamp;
  await field('fullName').fill(updatedName);
  await field('preferredLanguage').selectOption('en');
  await button('Save').click();
  await page.getByText('Changes saved.', { exact: true }).waitFor();
  assert.equal(await field('fullName').inputValue(), updatedName);
  if (secondarySchoolId) {
    const school = await page.evaluate(async () => await (await fetch('/api/wasl/me')).json());
    const target = school.memberships.findIndex(member => member.schoolId === secondarySchoolId);
    assert.ok(target >= 0, 'Second school role exists for workspace switching');
    await field('workspace').selectOption(String(target));
    await button('Switch workspace').click();
    await opened('Overview');
    await visit('profile');
    const next = await page.evaluate(async () => await (await fetch('/api/wasl/me')).json());
    assert.equal(next.activeSchoolId, secondarySchoolId);
    await field('workspace').selectOption(String(next.memberships.findIndex(member => member.schoolId === school.activeSchoolId)));
    await button('Switch workspace').click();
    await opened('Overview');
  }
  await language.selectOption('ar');
  await page.locator('html[lang=ar][dir=rtl]').waitFor();
  await page.reload();
  await page.locator('html[lang=ar][dir=rtl]').waitFor();
  for (const [locale, width] of [['ar',390],['en',390],['ar',1440],['en',1440]]) {
    await page.setViewportSize({ width,height:844 });
    await language.selectOption(locale);
    await visit('dashboard');
    await page.locator('.school-metrics .ds-metric').first().waitFor();
    const layout = await page.evaluate(() => {
      const language = document.querySelector('.school-header-actions select').getBoundingClientRect();
      const profile = document.querySelector('.school-identity').getBoundingClientRect();
      const [first,second] = document.querySelectorAll('.school-metrics .ds-metric');
      return { languageWidth: language.width,
        controlsSeparated: language.right <= profile.left || profile.right <= language.left,
        metricsShareRow: first.offsetTop === second.offsetTop,
        documentWidth: document.documentElement.scrollWidth };
    });
    assert.ok(layout.languageWidth >= 60 && layout.controlsSeparated && layout.metricsShareRow &&
      layout.documentWidth <= width, `${locale} School Admin layout at ${width}px: ${JSON.stringify(layout)}`);
    if (artifactRoot) await page.screenshot({ path: path.join(artifactRoot, `school-admin-dashboard-${locale}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width:390,height:844 });
  await language.selectOption('ar');
  await visit('dashboard');
  await page.getByRole('button', { name:'فتح قائمة التنقّل' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.locator('summary').filter({ hasText:'شؤون الطلبة' }).click();
  await drawer.getByRole('link', { name:'الطلبة', exact:true }).click();
  await heading('الطلبة').waitFor();
  await drawer.waitFor({ state:'hidden' });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
  await page.getByRole('button', { name:'فتح قائمة التنقّل' }).click();
  await page.keyboard.press('Escape');
  await drawer.waitFor({ state:'hidden' });
  await page.setViewportSize({ width:1440,height:900 });
  console.log('PASS profile update, locale persistence, mobile navigation, Escape dismissal and narrow viewport');

  if (artifactRoot) {
    await language.selectOption('en');
    const galleryDraft = await create('announcements', { title:'اجتماع الهيئة التدريسية', body:'يعقد الاجتماع في المكتبة المدرسية.', sectionSubjectId:assignment });
    await language.selectOption('ar');
    const ids = { teachers:teacher, students:student, parents:parent, memberships:membership, years:year,
      semesters:semester, grades:grade, sections:section, subjects:subject, assignments:assignment,
      enrollments:enrollment, links:relationship, announcements:announcement };
    const routes = ['dashboard','academics','users','profile','notifications','notifications/' + notificationId,
      'announcements/' + galleryDraft + '/edit', ...Object.keys(ids).flatMap(area => [
      area, area + '/' + ids[area], area + '/new',
      ...(['years','semesters','grades','sections','subjects','assignments','enrollments'].includes(area) ? [area + '/' + ids[area] + '/edit'] : []),
    ])];
    const completed = [];
    for (const [device,width,height] of [['desktop',1440,900],['mobile',390,844]]) {
      await mkdir(path.join(artifactRoot,device), { recursive:true });
      await page.setViewportSize({width,height});
      for (const route of routes) {
        await visit(route);
        await page.locator('.ds-content h1').waitFor();
        await page.locator('.ds-loading').first().waitFor({state:'hidden'});
        const slug = route.replace(/\/[0-9a-f-]{36}(?=\/|$)/i,'/details').replaceAll('/','-');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width,device + ' ' + slug);
        assert.equal(await page.getByRole('main').getByRole('alert').count(), 0, device + ' ' + slug);
        const file = device + '/' + slug + '.png';
        await page.screenshot({path:path.join(artifactRoot,file),fullPage:true,animations:'disabled'});
        completed.push(file);
      }
      await visit('years/' + year);
      await page.getByRole('button', { name:/^أرشفة/ }).first().click();
      const file = device + '/year-archive-confirmation.png';
      await page.screenshot({path:path.join(artifactRoot,file),animations:'disabled'});
      await page.keyboard.press('Escape');
      completed.push(file);
      await visit('announcements/' + galleryDraft);
      await page.getByRole('button', { name:/^نشر/ }).first().click();
      const publishFile = device + '/announcement-publish-confirmation.png';
      await page.screenshot({path:path.join(artifactRoot,publishFile),animations:'disabled'});
      await page.keyboard.press('Escape');
      completed.push(publishFile);
      if (device === 'mobile') {
        await visit('dashboard');
        await page.getByRole('button', { name:'فتح قائمة التنقّل' }).click();
        await drawer.locator('summary').filter({ hasText:'شؤون الطلبة' }).click();
        const drawerFile = device + '/navigation-drawer.png';
        await page.screenshot({path:path.join(artifactRoot,drawerFile),animations:'disabled'});
        await page.keyboard.press('Escape');
        completed.push(drawerFile);
      }
    }
    await writeFile(path.join(artifactRoot,'index.html'), '<!doctype html><meta charset="utf-8"><title>School Administrator screenshots</title><h1>School Administrator screenshots</h1><ul>' +
      completed.map(file => '<li><a href="' + file + '">' + file + '</a></li>').join('') + '</ul>');
  }
}

module.exports = { verifySchoolAdmin };
