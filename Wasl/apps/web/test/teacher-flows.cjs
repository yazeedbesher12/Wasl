
const assert = require('node:assert/strict');
const path = require('node:path');
const { mkdir, writeFile } = require('node:fs/promises');

async function reviewTeacherWorkspace(page, origin, fixtures) {
  const visit = route => page.goto(origin + '/teacher/' + route);
  const language = page.locator('.teacher-header-actions select');
  const heading = name => page.getByRole('heading',{name,level:1,exact:true});
  const field = name => page.locator('[name="'+name+'"]');
  const button = name => page.getByRole('button',{name,exact:true});

  await visit('classes');
  await field('search').fill('Mathematics');
  await button('Apply filters').click();
  await page.waitForURL(url => url.pathname.endsWith('/classes') && url.searchParams.get('search') === 'Mathematics');
  await page.getByRole('link',{name:'Mathematics',exact:true}).click();
  await page.waitForURL(url => url.pathname.endsWith('/classes/'+fixtures.classId));
  await page.locator('#roster table tbody tr').first().waitFor();
  await page.goBack();
  await page.waitForURL(url => url.pathname.endsWith('/classes') && url.searchParams.get('search') === 'Mathematics');
  assert.equal(await field('search').inputValue(),'Mathematics');

  await visit('units/new?sectionSubjectId='+fixtures.classId);
  await button('Save').click();
  await field('title').and(page.locator('[aria-invalid=true]')).waitFor();
  await field('title').fill('Unsaved classroom draft');
  await page.getByRole('link',{name:'Cancel',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Discard changes',exact:true}).click();
  await page.waitForURL(url => url.pathname.endsWith('/units'));

  // Interpret the input in Palestine even when the browser runs elsewhere.
  const differentZone = await page.context().browser().newContext({
    storageState:await page.context().storageState(), timezoneId:'Pacific/Honolulu',
  });
  let scheduledDraft;
  try {
    const editor = await differentZone.newPage();
    await editor.goto(origin + '/teacher/assessments/new?sectionSubjectId=' + fixtures.classId);
    await editor.locator('[name=title]').fill('تقييم مجدول في توقيت فلسطين');
    await editor.locator('[name=opensAt]').fill('2031-01-15T10:00');
    await editor.locator('[name=dueAt]').fill('2031-01-15T09:00');
    await editor.getByRole('button',{name:'Save',exact:true}).click();
    await editor.locator('[name=dueAt][aria-invalid=true]').waitFor();
    await editor.locator('[name=dueAt]').fill('2031-01-15T12:00');
    const created = editor.waitForResponse(response => response.url().endsWith('/api/wasl/assessments') && response.request().method() === 'POST');
    await editor.getByRole('button',{name:'Save',exact:true}).click();
    const response = await created;
    assert.ok(response.ok());
    const assessment = await response.json();
    assert.equal(assessment.opensAt,'2031-01-15T08:00:00.000Z');
    assert.equal(assessment.dueAt,'2031-01-15T10:00:00.000Z');
    scheduledDraft = assessment.id;
    await editor.locator('.learning-row').filter({hasText:'Explain the real API integration'})
      .getByRole('button',{name:'Add question',exact:true}).click();
    await editor.getByRole('button',{name:'Save assessment questions',exact:true}).click();
    await editor.getByRole('button',{name:'Publish',exact:true}).click();
    await editor.getByRole('dialog').getByRole('button',{name:'Publish',exact:true}).click();
    await editor.getByText('Scheduled',{exact:true}).waitFor();
    await editor.getByRole('button',{name:'Unpublish',exact:true}).click();
    await editor.getByRole('dialog').getByRole('button',{name:'Unpublish',exact:true}).click();
    await editor.getByText('Draft',{exact:true}).waitFor();
  } finally {
    await differentZone.close();
  }
  console.log('PASS Teacher Palestine scheduling from another timezone, invalid deadline, scheduled publication and unpublish');

  await visit('settings');
  await heading('My account').waitFor();
  const longName='ريم عبد الرحمن أبو غوش – Reem Al-Bireh ' + 'القدومي '.repeat(11);
  await field('fullName').fill(longName);
  await field('preferredLanguage').selectOption('en');
  await button('Save').click();
  await page.getByText('Changes saved.',{exact:true}).waitFor();
  const readMe = () => page.evaluate(async () => (await (await fetch('/api/wasl/me')).json()));
  const first = await readMe();
  assert.equal(first.fullName,longName.trim());
  assert.equal(first.preferredLanguage,'en');
  const switchTo = async (current, id) => {
    const index = current.memberships.findIndex(member => member.schoolId === id && member.role === 'TEACHER');
    assert.ok(index >= 0);
    await field('workspace').selectOption(String(index));
    await button('Switch workspace').click();
    await page.waitForURL(url => url.pathname === '/teacher/dashboard');
    const next = await readMe();
    assert.equal(next.activeSchoolId,id);
    return next;
  };
  const next = await switchTo(first,fixtures.secondarySchool);
  await visit('profile');
  await switchTo(next,first.activeSchoolId);
  await language.selectOption('ar');
  await page.locator('html[lang=ar][dir=rtl]').waitFor();
  await page.setViewportSize({width:390,height:844});
  await visit('dashboard');
  await heading('نظرة عامة').waitFor();
  await button('فتح قائمة التنقّل').click();
  const drawer=page.getByRole('dialog');
  await drawer.locator('summary').filter({hasText:'المحتوى التعليمي'}).click();
  await drawer.getByRole('link',{name:'الدروس',exact:true}).click();
  await page.waitForURL(url => url.pathname === '/teacher/lessons');
  await drawer.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
  await button('فتح قائمة التنقّل').click();
  await page.keyboard.press('Escape');
  await drawer.waitFor({state:'hidden'});
  console.log('PASS Teacher search and history, form validation, account preference and workspace switching, Arabic RTL drawer');

  if (fixtures.artifactRoot) {
    const { artifactRoot,classId,unitId,lessonId,bankId,questionId,assessmentId,submissionId,resourceId,announcementId,notificationId } = fixtures;
    const routes = [
      ['dashboard','dashboard'],['classes','classes'],['class-roster','classes/'+classId],
      ['units','units'],['unit-details','units/'+unitId],['unit-edit','units/'+unitId+'/edit'],
      ['lessons','lessons'],['lesson-details','lessons/'+lessonId],['lesson-new','lessons/new?unitId='+unitId],
      ['resources','resources'],['resource-details','resources/'+resourceId],['resource-new','resources/new'],
      ['banks','banks'],['bank-details','banks/'+bankId],['bank-edit','banks/'+bankId+'/edit'],
      ['questions','questions'],['question-details','questions/'+questionId],['question-new','questions/new'],
      ['assessments','assessments'],['assessment-details','assessments/'+assessmentId],['assessment-new','assessments/new'],
      ['assessment-question-picker','assessments/'+scheduledDraft],['assessment-edit','assessments/'+scheduledDraft+'/edit'],
      ['grading','gradebook?assessment='+assessmentId],['submission-details','submissions/'+submissionId],
      ['announcements','announcements'],['announcement-details','announcements/'+announcementId],['announcement-new','announcements/new'],
      ['notifications','notifications'],['notification-preview','notifications/'+notificationId],['profile','profile'],
    ];
    const completed=[];
    for (const [device,width,height] of [['desktop',1440,900],['mobile',390,844]]) {
      await mkdir(path.join(artifactRoot,device),{recursive:true});
      await page.setViewportSize({width,height});
      for (const [label,route] of routes) {
        await visit(route);
        await page.locator('.teacher-workspace main h1').waitFor();
        await page.locator('main .ds-loading').first().waitFor({state:'hidden'});
        await page.waitForLoadState('networkidle');
        assert.equal(await page.getByRole('main').getByRole('alert').count(),0,route);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width,route);
        const file=device+'/'+label+'.png';
        await page.screenshot({path:path.join(artifactRoot,file),fullPage:true,animations:'disabled'});
        completed.push(file);
      }
      if (device === 'mobile') {
        await button('فتح قائمة التنقّل').click();
        await page.screenshot({path:path.join(artifactRoot,'mobile/navigation.png'),animations:'disabled'});
        completed.push('mobile/navigation.png');
        await page.keyboard.press('Escape');
      }
    }
    await writeFile(path.join(artifactRoot,'index.html'),'<!doctype html><html lang="en"><meta charset="utf-8"><title>Teacher workspace screenshots</title><h1>Teacher workspace screenshots</h1><ul>'+
      completed.map(file => '<li><a href="'+file+'">'+file+'</a></li>').join('')+'</ul></html>');
    console.log('PASS Arabic Teacher screenshots at both widths ('+completed.length+')');
  }
  await page.setViewportSize({width:1280,height:900});
  await language.selectOption('en');
  await visit('dashboard');
  await page.locator('html[lang=en][dir=ltr]').waitFor();
}

module.exports={reviewTeacherWorkspace};
