// Run against a marker-verified PostgreSQL 17 disposable lab only (pnpm ci:database).
const assert = require('node:assert/strict');
const { createHmac, randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { NestFactory } = require('@nestjs/core');
const request = require('supertest');
const { configureApp } = require('../src/setup');
const { PrismaClient } = require('@prisma/client');
const { PrismaStorage } = require('../src/foundation/prisma.adapter');
const { FoundationService } = require('../src/foundation/foundation.service');
const { LearningService } = require('../src/foundation/learning.service');
const { AssessmentService } = require('../src/foundation/assessment.service');
const { ContentService } = require('../src/foundation/content.service');
const { SupportContext } = require('../src/foundation/support.context');
const { ScheduleService } = require('../src/foundation/schedule.service');
const { DiscussionService } = require('../src/foundation/discussion.service');
const { ImportService } = require('../src/foundation/import.service');
const { TrackingService } = require('../src/foundation/tracking.service');
const { SkillsService } = require('../src/foundation/skills.service');
const { CatchUpService } = require('../src/foundation/catchup.service');
const { AlertsService } = require('../src/foundation/alerts.service');

const roles = { tenant: 'wasl_tenant', auth: 'wasl_auth', platform: 'wasl_platform', academicAdmin: 'wasl_academic_admin', assessmentStaff: 'wasl_assessment_staff' };
const denied = e => e.meta?.code === '42501' || e.code === 'P2010' && e.meta?.code === '42501' || /row-level security|permission denied/i.test(String(e.message));
const notFound = e => e.getStatus?.() === 404;
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const TABLES = ['lesson_experiments', 'experiment_attempts', 'offline_packs', 'reading_passages', 'reading_attempts', 'video_publications', 'video_attempts', 'support_group_assignments', 'spaced_review_states', 'misconception_reviews', 'adaptive_pools', 'adaptive_sessions', 'timetable_slots', 'discussions', 'discussion_posts', 'devices', 'attendance_records', 'lesson_view_progress', 'skills', 'skill_prerequisites',
  'question_skills', 'skill_evidence', 'path_rules', 'catch_up_plans', 'catch_up_items', 'support_alerts', 'intervention_plans'];

test('learning-support tables enforce verified relationships in PostgreSQL', async t => {
  const urls = { tenant: process.env.DATABASE_URL, auth: process.env.AUTH_DATABASE_URL, platform: process.env.PLATFORM_DATABASE_URL,
    academicAdmin: process.env.ACADEMIC_ADMIN_DATABASE_URL, assessmentStaff: process.env.ASSESSMENT_STAFF_DATABASE_URL };
  const marker = process.env.WASL_LAB_ID;
  assert.ok(/^wasl-pg17-lab-[a-f0-9]{10}$/.test(marker ?? '') && !process.env.MIGRATION_DATABASE_URL);
  for (const [name, value] of Object.entries(urls)) {
    const parsed = new URL(value);
    assert.ok(parsed.hostname === '127.0.0.1' && parsed.pathname === '/wasl_db02_disposable' && parsed.username === roles[name]);
  }
  const key = Buffer.from(process.env.WASL_SUBJECT_PROOF_KEY ?? '', 'hex');
  assert.equal(key.length, 32);
  const client = value => {
    const parsed = new URL(value); parsed.searchParams.set('connection_limit', '1');
    const db = new PrismaClient({ datasources: { db: { url: parsed.href } } });
    t.after(() => db.$disconnect());
    return db;
  };
  const tenant = client(urls.tenant);
  const staffDb = client(urls.assessmentStaff);
  const academicDb = client(urls.academicAdmin);
  const platformDb = client(urls.platform);
  const [platform] = await platformDb.$queryRaw`SELECT m.id AS "membershipId", m.user_id AS sub, u.email, 'PLATFORM_ADMIN' AS role,
    NULL::uuid AS "schoolId" FROM public.memberships m JOIN public.users u ON u.id = m.user_id WHERE m.role = 'PLATFORM_ADMIN' LIMIT 1`;

  const storage = await PrismaStorage.open(urls, key);
  t.after(() => storage.onModuleDestroy());
  const foundation = new FoundationService(storage);
  const learning = new LearningService(storage);
  const grading = new AssessmentService(storage);
  const content = new ContentService(storage);
  const ctx = new SupportContext(storage);
  const schedule = new ScheduleService(ctx);
  const discussions = new DiscussionService(ctx);
  const importer = new ImportService(storage);
  const tracking = new TrackingService(ctx);
  const skills = new SkillsService(ctx);
  const catchUp = new CatchUpService(ctx);
  const alerts = new AlertsService(ctx);

  const password = randomUUID();
  const email = () => `fictional-${randomUUID()}@wasl.test`;
  const actor = ({ user, membership }) => ({ sub: user.id, email: user.email, role: membership.role, schoolId: membership.schoolId, membershipId: membership.id });
  async function fixtures(name) {
    const school = await foundation.createSchool(platform, { name });
    const admin = actor(await foundation.provisionAdministrator(platform, school.id, { email: email(), fullName: 'Fictional Admin', password }));
    const create = async role => actor(await foundation.createUser(admin, { email: email(), fullName: `Fictional ${role}`, password, role }));
    const teacher = await create('TEACHER');
    const outsider = await create('TEACHER');
    const student = await create('STUDENT');
    const peer = await create('STUDENT');
    const parent = await create('PARENT');
    const link = await foundation.createLink(admin, { parentId: parent.sub, studentId: student.sub });
    await foundation.linkStatus(admin, link.id, 'VERIFIED');
    const year = await foundation.saveAcademic(admin, 'academicYears', { name: 'Fictional Year', startDate: '2026-01-01', endDate: '2027-12-31' });
    const grade = await foundation.saveAcademic(admin, 'grades', { name: 'Fictional Grade', level: 8 });
    const section = await foundation.saveAcademic(admin, 'sections', { name: 'A', gradeId: grade.id, academicYearId: year.id });
    const subject = await foundation.saveAcademic(admin, 'subjects', { nameEn: 'Fictional Subject', nameAr: 'مادة' });
    const assignment = await foundation.saveAcademic(admin, 'sectionSubjects', { sectionId: section.id, subjectId: subject.id, teacherId: teacher.sub });
    await foundation.saveAcademic(admin, 'enrollments', { sectionId: section.id, studentId: student.sub });
    await foundation.saveAcademic(admin, 'enrollments', { sectionId: section.id, studentId: peer.sub });
    const unit = await content.createUnit(teacher, { sectionSubjectId: assignment.id, title: 'Unit' });
    const lesson = await content.createLesson(teacher, { unitId: unit.id, title: 'Lesson', body: 'Fictional body' });
    await content.updateLesson(teacher, lesson.id, { status: 'PUBLISHED' });
    const bank = await learning.createQuestionBank(teacher, { subjectId: subject.id, name: 'Bank' });
    const q1 = await learning.createQuestion(teacher, bank.id, { type: 'MULTIPLE_CHOICE', text: 'One', points: 4, options: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: false }] });
    const q2 = await learning.createQuestion(teacher, bank.id, { type: 'MULTIPLE_CHOICE', text: 'Two', points: 6, options: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: false }] });
    return { school, admin, teacher, outsider, student, peer, parent, section, subject, assignment, lesson, bank, q1, q2 };
  }
  const a = await fixtures('Fictional Support Alpha');
  const b = await fixtures('Fictional Support Beta');

  const filesDir = await mkdtemp(join(tmpdir(), 'wasl-postgres-acceptance-'));
  t.after(() => rm(filesDir, { recursive: true, force: true }));
  process.env.WASL_FILES_DIR = filesDir;
  process.env.WASL_ADAPTIVE_KEY = require('node:crypto').randomBytes(32).toString('hex');
  const { AppModule } = require('../src/app.module');
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  configureApp(app);
  await app.init();

  async function api(method, path, token, status, body) {
    const call = request(app.getHttpServer())[method]('/api/v1' + path);
    if (token) call.set('Authorization', 'Bearer ' + token);
    if (body !== undefined) call.send(body);
    const response = await call;
    assert.equal(response.status, status, method + ' ' + path);
    return response.body;
  }

  async function login(email, pass = password, status = 200) {
    return api('post', '/auth/login', null, status, { email, password: pass });
  }

  const teacherToken = (await login(a.teacher.email)).accessToken;
  const studentToken = (await login(a.student.email)).accessToken;
  const parentToken = (await login(a.parent.email)).accessToken;
  const adminToken = (await login(a.admin.email)).accessToken;

  const install = (tx, p) => tx.$queryRaw`SELECT set_config('app.assessment_proof', ${p.payload}, true) IS NOT NULL, set_config('app.assessment_tag', ${p.tag}, true) IS NOT NULL`;
  async function proof(tx, who, target, operation, options = {}) {
    const [binding] = await tx.$queryRaw`SELECT oid::text AS database, pg_backend_pid() AS pid, pg_current_xact_id()::text AS xid, session_user::text AS login
      FROM pg_catalog.pg_database WHERE datname = current_database()`;
    const payload = JSON.stringify([binding.database, binding.pid, binding.xid, binding.login, Date.now() + 15000,
      who.sub, who.membershipId, options.school ?? who.schoolId, `assessment:${operation}`, target]);
    return { payload, tag: createHmac('sha256', key).update(payload).digest('hex') };
  }
  const as = (db, who, operation, work, target = who.sub, options) => db.$transaction(async tx => { await install(tx, await proof(tx, who, target, operation, options)); return work(tx); });

  let evidenceAssessment;
  await t.test('every workflow succeeds through the restricted runtime roles', async () => {
    const slot = await schedule.create(a.admin, { sectionSubjectId: a.assignment.id, weekday: 1, startsAt: '08:00', endsAt: '08:45', room: 'Lab' });
    await assert.rejects(schedule.create(a.admin, { sectionSubjectId: a.assignment.id, weekday: 1, startsAt: '08:15', endsAt: '09:00' }), e => e.getStatus?.() === 409);
    await assert.rejects(schedule.create(b.admin, { sectionSubjectId: a.assignment.id, weekday: 2, startsAt: '08:00', endsAt: '08:45' }), notFound);
    assert.deepEqual((await schedule.list(a.student)).map(e => e.slot.id), [slot.id]);
    assert.deepEqual((await schedule.list(a.teacher)).map(e => e.class.subjectNameAr), ['مادة']);
    assert.deepEqual(await schedule.list(a.outsider), []);
    assert.equal((await schedule.child(a.parent, a.student.sub)).length, 1);
    await schedule.update(a.admin, slot.id, { room: null });

    const thread = await discussions.create(a.student, { sectionSubjectId: a.assignment.id, title: 'Question', body: 'Fictional question' });
    await discussions.reply(a.teacher, thread.id, 'Fictional answer');
    assert.equal((await discussions.get(a.peer, thread.id)).posts.length, 1);
    await assert.rejects(discussions.get(b.student, thread.id), notFound);
    await discussions.lock(a.teacher, thread.id, true);
    await assert.rejects(discussions.reply(a.student, thread.id, 'Late'), e => e.getStatus?.() === 409);

    await discussions.registerDevice(a.parent, { token: 'not-an-expo-token-' + randomUUID(), platform: 'WEB' });
    const result = await importer.import(a.admin, `email,fullName,role,password\n${email()},Fictional Import,student,${password}\n`);
    assert.equal(result.created, 1);

    await tracking.saveAttendance(a.teacher, { sectionSubjectId: a.assignment.id, date: day(0), entries: [{ studentId: a.student.sub, status: 'ABSENT' }, { studentId: a.peer.sub, status: 'PRESENT' }] });
    for (const offset of [-1, -2]) await tracking.saveAttendance(a.teacher, { sectionSubjectId: a.assignment.id, date: day(offset), entries: [{ studentId: a.student.sub, status: 'ABSENT' }] });
    assert.equal((await tracking.myAttendance(a.student)).counts.ABSENT, 3);
    assert.equal((await tracking.myAttendance(a.peer)).counts.PRESENT, 1);
    assert.equal((await tracking.childAttendance(a.parent, a.student.sub)).records.length, 3);
    await tracking.saveProgress(a.peer, a.lesson.id, 100);
    assert.equal((await tracking.classProgress(a.teacher, a.assignment.id)).students.find(s => s.student.id === a.peer.sub).completed, 1);

    const base = await skills.create(a.teacher, { subjectId: a.subject.id, nameAr: 'أساس', nameEn: 'Base' });
    const next = await skills.create(a.teacher, { subjectId: a.subject.id, nameAr: 'تالي', nameEn: 'Next', prerequisiteIds: [base.id] });
    await skills.setQuestionSkills(a.teacher, a.q1.id, [base.id]);
    await skills.setQuestionSkills(a.teacher, a.q2.id, [next.id]);
    assert.deepEqual((await skills.questionSkills(a.teacher, a.q1.id)).skillIds, [base.id]);
    await assert.rejects(skills.setQuestionSkills(a.outsider, a.q1.id, []), notFound);

    const activity = await api('post', '/adaptive', teacherToken, 201, {
      sectionSubjectId: a.assignment.id, unitId: a.lesson.unitId, bankId: a.bank.id,
      targetIds: [base.id], mode: 'PRACTICE', limit: 2,
      items: [{ id: a.q1.id, skillId: base.id, difficulty: 2, hint: 'Think again' }],
    });
    const path = '/adaptive/' + activity.id;
    const first = await api('post', path + '/start', studentToken, 200, {});
    assert.equal(first.current.id, a.q1.id);
    assert.equal(first.current.options[0].isCorrect, undefined);
    await api('post', path + '/help', studentToken, 200, { questionId: a.q1.id });
    const submit = () => api('post', path + '/answer', studentToken, 200,
      { questionId: a.q1.id, optionId: first.current.options.find(o => o.text === 'A').id });
    const [done, retry] = await Promise.all([submit(), submit()]);
    assert.deepEqual(done, retry);
    assert.equal(done.report[0].assisted, 1);
    assert.equal(done.stop, 'exhausted');
    const followup = await learning.createQuestion(a.teacher, a.bank.id, { type: 'MULTIPLE_CHOICE', text: 'New check', points: 1,
      options: [{ text: 'Yes', isCorrect: true }, { text: 'No', isCorrect: false }] });
    await api('post', '/adaptive', teacherToken, 201, {
      sectionSubjectId: a.assignment.id, unitId: a.lesson.unitId, bankId: a.bank.id, targetIds: [base.id], mode: 'PRACTICE', limit: 1,
      items: [{ id: followup.id, skillId: base.id, difficulty: 1 }],
    });
    await api('post', path + '/explain', studentToken, 200, { revision: done.coaching.revision, action: 'start', locale: 'en' });
    const taught = await api('post', path + '/start', studentToken, 200, {});
    assert.equal(taught.coaching.message.fallback, true);
    assert.equal(taught.coaching.lessons[0].id, a.lesson.id);
    await api('post', path + '/check', studentToken, 200, { revision: taught.coaching.revision });
    const check = (await api('post', path + '/start', studentToken, 200, {})).coaching.check;
    assert.equal(check.id, followup.id);
    const answerCheck = () => api('post', path + '/check/answer', studentToken, 200,
      { questionId: check.id, optionId: check.options.find(o => o.text === 'Yes').id });
    await Promise.all([answerCheck(), answerCheck()]);
    const childView = await api('get', '/adaptive/children/' + a.student.sub + '?schoolId=' + a.school.id, parentToken, 200);
    assert.equal(childView.activities[0].progress[0].supportHistory[0].independent, 1);
    assert.equal(childView.activities[0].progress[0].report[0].finding, 'insufficient');
    await api('get', '/adaptive/children/' + a.peer.sub + '?schoolId=' + a.school.id, parentToken, 404);
    for (const actor of [a.peer, b.student, a.outsider]) {
      await as(tenant, actor, 'metadata', async tx => assert.deepEqual(await tx.adaptiveSession.findMany(), []));
    }
    await as(tenant, a.teacher, 'metadata', async tx => assert.equal(await tx.adaptiveSession.count(), 1));
    await as(tenant, a.parent, 'metadata', async tx => assert.equal((await tx.adaptiveSession.updateMany({ data: { state: '{}' } })).count, 0));

    // Misconception review writes use a separate append-only table; teachers still cannot edit learner answers.
    const patternItems = [];
    for (let i = 0; i < 4; i++) {
      const q = await learning.createQuestion(a.teacher, a.bank.id, { type: 'MULTIPLE_CHOICE', text: 'Fraction pattern ' + i, points: 1,
        options: [{ text: 'Correct', isCorrect: true }, { text: 'Add both parts', isCorrect: false }] });
      patternItems.push({ id: q.id, skillId: base.id, difficulty: 2,
        misconceptionTags: [{ optionId: q.options.find(o => !o.isCorrect).id, misconceptionId: 'add-both' }] });
    }
    const configured = await api('post', '/adaptive', teacherToken, 201, {
      sectionSubjectId: a.assignment.id, unitId: a.lesson.unitId, bankId: a.bank.id, targetIds: [base.id], mode: 'DIAGNOSTIC', limit: 1,
      items: patternItems, misconceptions: [{ id: 'add-both', skillId: base.id, nameAr: 'جمع البسط والمقام', nameEn: 'Add both parts', lessonIds: [a.lesson.id] }],
    });
    const patternPath = '/adaptive/' + configured.id;
    const entry = await api('post', patternPath + '/start', studentToken, 200, {});
    const suspect = await api('post', patternPath + '/answer', studentToken, 200, {
      questionId: entry.current.id, optionId: entry.current.options.find(o => o.text === 'Add both parts').id,
    });
    const finding = suspect.misconceptions.findings[0];
    assert.equal(finding.status, 'suspected');
    assert.equal(finding.nameEn, undefined);
    await api('post', patternPath + '/misconceptions/verify', studentToken, 200, { patternId: finding.id, revision: finding.revision });
    const verification = (await api('post', patternPath + '/start', studentToken, 200, {})).coaching.check;
    const verifyAnswer = () => api('post', patternPath + '/check/answer', studentToken, 200, {
      questionId: verification.id, optionId: verification.options.find(o => o.text === 'Add both parts').id,
    });
    await Promise.all([verifyAnswer(), verifyAnswer()]);
    const supported = await api('post', patternPath + '/start', studentToken, 200, {});
    assert.equal(supported.misconceptions.findings[0].status, 'supported');
    assert.deepEqual(supported.report, suspect.report);
    const teacherPatterns = (await api('get', '/adaptive', teacherToken, 200)).activities.find(x => x.id === configured.id).progress[0];
    const target = teacherPatterns.misconceptions.reviewTarget;
    const reviewPath = '/adaptive/' + target.sessionId + '/misconceptions/review';
    const review = { patternId: 'add-both', revision: target.revision, decision: 'REJECT', note: 'Discussed another strategy with the student' };
    await api('post', reviewPath, (await login(a.outsider.email)).accessToken, 404, review);
    await api('post', reviewPath, parentToken, 403, review);
    await api('post', reviewPath, studentToken, 403, review);
    await api('post', reviewPath, teacherToken, 200, review);
    await api('post', reviewPath, teacherToken, 409, review);
    const rejected = await api('post', patternPath + '/start', studentToken, 200, {});
    assert.equal(rejected.misconceptions.findings[0].decision, 'REJECT');
    assert.deepEqual(rejected.report, suspect.report);
    const childPattern = (await api('get', '/adaptive/children/' + a.student.sub + '?schoolId=' + a.school.id, parentToken, 200)).activities.find(x => x.id === configured.id).progress[0];
    assert.equal(childPattern.misconceptions.findings[0].decision, 'REJECT');
    assert.equal(childPattern.misconceptions.findings[0].reviews, undefined);
    for (const who of [a.peer, b.student, a.outsider]) {
      await as(tenant, who, 'metadata', async tx => assert.deepEqual(await tx.misconceptionReview.findMany(), []));
    }
    const beforeState = await as(tenant, a.student, 'metadata', tx => tx.adaptiveSession.findUnique({ where: { id: target.sessionId } }));
    assert.equal(JSON.parse(beforeState.state).misconceptionReviews, undefined);
    await as(tenant, a.teacher, 'content-write', async tx => {
      assert.equal((await tx.adaptiveSession.updateMany({where: {id: target.sessionId}, data: {state: '{}'}})).count, 0);
    });
    await assert.rejects(as(tenant, a.student, 'metadata', tx => tx.misconceptionReview.create({data: {
      id: randomUUID(), schoolId: a.school.id, sectionSubjectId: a.assignment.id, sessionId: target.sessionId,
      patternId: 'add-both', decision: 'CONFIRM', note: 'Unauthorized learner', reviewedBy: a.student.sub, createdAt: new Date(),
    }})), denied);
    await assert.rejects(as(tenant, a.teacher, 'content-write', tx => tx.misconceptionReview.updateMany({data: {note: 'Overwrite history'}})), denied);
    await assert.rejects(as(tenant, a.teacher, 'content-write', tx => tx.misconceptionReview.deleteMany()), denied);

    const work = await grading.create(a.teacher, { sectionSubjectId: a.assignment.id, type: 'ASSIGNMENT', title: 'Evidence' });
    evidenceAssessment = work;
    await grading.replaceQuestions(a.teacher, work.id, { questions: [{ questionId: a.q1.id, order: 0 }, { questionId: a.q2.id, order: 1 }] });
    const published = await grading.publish(a.teacher, work.id);
    const options = Object.fromEntries(published.questions.map(q => [q.id, q.options.find(o => o.isCorrect).id]));
    const submitted = await grading.save(a.student, work.id, { answers: [a.q1, a.q2].map(q => ({ questionId: q.id, optionId: options[q.id] })) }, true);
    await grading.transition(a.teacher, work.id, 'close');
    await grading.grade(a.teacher, submitted.id, { answers: [{ questionId: a.q1.id, score: 4 }, { questionId: a.q2.id, score: 1.5 }] });
    const studentSkills = '/me/skills';
    const childSkills = '/parent/children/' + a.student.sub + '/skills';
    const skillScores = map => Object.fromEntries(map.subjects[0].skills.map(s => [s.skill.id, s.score]));
    for (const [path, token] of [[studentSkills, studentToken], [childSkills, parentToken]]) {
      assert.deepEqual(skillScores(await api('get', path, token, 200)), { [base.id]: null, [next.id]: null });
    }
    await api('post', '/assessments/' + work.id + '/release', teacherToken, 200);
    for (const [path, token] of [[studentSkills, studentToken], [childSkills, parentToken]]) {
      assert.deepEqual(skillScores(await api('get', path, token, 200)), { [base.id]: 100, [next.id]: 25 });
    }
    // Spaced review uses released skill evidence and persists independently of official marks.
    const freshReview = await learning.createQuestion(a.teacher, a.bank.id, {type: 'MULTIPLE_CHOICE', text: 'Fresh spaced review question', points: 1,
      options: [{text: 'Correct', isCorrect: true}, {text: 'Incorrect', isCorrect: false}]});
    await api('post', '/adaptive', teacherToken, 201, {sectionSubjectId: a.assignment.id, unitId: a.lesson.unitId, bankId: a.bank.id,
      targetIds: [base.id], mode: 'PRACTICE', limit: 1, items: [{id: freshReview.id, skillId: base.id, difficulty: 1}]});
    const due = await api('get', '/review', studentToken, 200);
    assert.equal(due.classes[0].students[0].skills.length, 1);
    const spacedPath = '/review/' + a.assignment.id;
    const reviewStart = () => api('post', spacedPath + '/start', studentToken, 200, {});
    const [reviewOne, reviewRetry] = await Promise.all([reviewStart(), reviewStart()]);
    assert.deepEqual(reviewOne, reviewRetry);
    assert.ok(reviewOne.current);
    assert.equal(reviewOne.current.options[0].isCorrect, undefined);
    const reviewAnswer = () => api('post', spacedPath + '/answer', studentToken, 200, {
      questionId: reviewOne.current.id, optionId: reviewOne.current.options.find(o => o.text === 'Correct').id, day: reviewOne.day,
    });
    const [reviewDone, reviewDuplicate] = await Promise.all([reviewAnswer(), reviewAnswer()]);
    assert.deepEqual(reviewDone, reviewDuplicate);
    assert.equal(reviewDone.skills[0].interval, 1);
    assert.equal(reviewDone.skills[0].streak, 1);
    assert.deepEqual(skillScores(await api('get', studentSkills, studentToken, 200)), { [base.id]: 100, [next.id]: 25 });
    const reviewChild = await api('get', '/review/children/' + a.student.sub + '?schoolId=' + a.school.id, parentToken, 200);
    assert.equal(reviewChild.classes[0].students[0].current, undefined);
    assert.equal(reviewChild.classes[0].students[0].last, undefined);
    for (const who of [a.peer, b.student, a.outsider]) await as(tenant, who, 'metadata', async tx => assert.deepEqual(await tx.spacedReviewState.findMany(), []));
    await as(tenant, a.teacher, 'content-write', async tx => assert.equal((await tx.spacedReviewState.updateMany({data: {state: '{}'}})).count, 0));
    await as(tenant, a.parent, 'metadata', async tx => assert.equal((await tx.spacedReviewState.updateMany({data: {state: '{}'}})).count, 0));
    const experimentPath = '/lessons/' + a.lesson.id + '/experiment';
    const { id: experimentId } = await api('post', experimentPath, teacherToken, 201, { kind: 'line', instruction: 'Compare slopes' });
    const experimentAttempt = { experimentId, prediction: 8, explanation: 'Changing the slope changes the rise.',
      observations: [{ input: 4, factor: 2 }, { input: 4, factor: 3 }] };
    const saveExperiment = () => api('post', experimentPath + '/attempts', studentToken, 201, experimentAttempt);
    const [experimentResult, repeatedExperiment] = await Promise.all([saveExperiment(), saveExperiment()]);
    assert.equal(experimentResult.reference, 9);
    assert.deepEqual(experimentResult.values, [9, 13]);
    assert.deepEqual(repeatedExperiment, experimentResult);
    assert.deepEqual((await api('get', experimentPath, teacherToken, 200)).learners[0].result, experimentResult);
    for (const who of [a.peer, b.student, a.outsider, a.parent]) {
      await as(tenant, who, 'metadata', async tx => assert.deepEqual(await tx.experimentAttempt.findMany(), []));
    }

    const readingPath = '/lessons/' + a.lesson.id + '/reading-coach';
    const reading = await api('post', readingPath, teacherToken, 201, { text: 'The small bird sings.' });
    const readingView = await api('get', readingPath, studentToken, 200);
    const attempted = await api('post', readingPath + '/attempts', studentToken, 201, {
      passageId: reading.id, attemptId: readingView.attemptId, transcript: 'The bird sings',
    });
    assert.equal(attempted.matched, 3);
    assert.deepEqual(attempted.words, [{ word: 'small' }]);
    const readingRetry = await api('get', readingPath, studentToken, 200);
    await api('post', readingPath + '/attempts', studentToken, 201, {
      passageId: reading.id, attemptId: readingRetry.attemptId, transcript: reading.text,
    });
    assert.equal((await api('get', readingPath, studentToken, 200)).attempts.length, 2);
    assert.equal((await api('get', readingPath, teacherToken, 200)).learners[0].attempt.matched, 4);
    for (const who of [a.peer, b.student, a.outsider, a.parent]) {
      await as(tenant, who, 'metadata', async tx => assert.deepEqual(await tx.readingAttempt.findMany(), []));
    }

    const videoPath = '/lessons/' + a.lesson.id + '/video';
    const videoQuestion = { prompt: 'What did you notice?', options: ['A', 'B'], correct: 0 };
    const videoSetup = { url: 'https://example.test/lesson.mp4', checkpoints: [{ second: 5,
      question: videoQuestion, explanation: 'Review the example', practice: { ...videoQuestion, correct: 1 } }] };
    assert.deepEqual((await api('get', videoPath, studentToken, 200)).video, null);
    const { version } = await api('post', videoPath, teacherToken, 201, videoSetup);
    const visibleVideo = (await api('get', videoPath, studentToken, 200)).video;
    assert.equal(visibleVideo.point.question.correct, undefined);
    await api('post', videoPath + '/finish', studentToken, 409, { version });
    const wrong = { version, index: 0, stage: 'question', option: 1 };
    const answerVideo = () => api('post', videoPath + '/answer', studentToken, 200, wrong);
    const [branch, retryBranch] = await Promise.all([answerVideo(), answerVideo()]);
    assert.deepEqual(branch, retryBranch);
    assert.equal(branch.point.stage, 'practice');
    assert.equal(branch.point.question.correct, undefined);
    await api('post', videoPath + '/answer', studentToken, 200, { ...wrong, stage: 'practice' });
    assert.equal((await api('post', videoPath + '/finish', studentToken, 200, { version })).complete, true);
    const videoReport = (await api('get', videoPath, teacherToken, 200)).video;
    assert.equal(videoReport.learners[0].correct, 0);
    assert.equal(videoReport.learners[0].complete, true);
    assert.equal(videoReport.points[0].practiceCorrect, 1);
    for (const who of [a.peer, b.student, a.outsider, a.parent]) {
      await as(tenant, who, 'metadata', async tx => assert.deepEqual(await tx.videoAttempt.findMany(), []));
    }

    const groupsPath = '/support-groups/' + a.assignment.id;
    const suggestions = await api('get', groupsPath, teacherToken, 200);
    assert.equal(suggestions.suggestions.length, 1);
    const group = suggestions.suggestions[0];
    assert.equal(group.skill.id, next.id);
    assert.deepEqual(group.students.map(s => [s.student.id, s.score]), [[a.student.sub, 25]]);
    assert.deepEqual(await api('get', '/support-groups/mine', studentToken, 200), []);
    const selection = { skillId: next.id, lessonId: a.lesson.id, studentIds: [a.student.sub] };
    await api('post', groupsPath + '/assign', (await login(a.outsider.email)).accessToken, 404, selection);
    await api('post', groupsPath + '/assign', teacherToken, 400, { ...selection, studentIds: [a.student.sub, b.student.sub] });
    await api('post', groupsPath + '/assign', teacherToken, 201, selection);
    await api('post', groupsPath + '/assign', teacherToken, 201, selection);
    const assigned = await api('get', '/support-groups/mine', studentToken, 200);
    assert.deepEqual(assigned.map(row => [row.skill.id, row.lesson.id]), [[next.id, a.lesson.id]]);
    await api('get', '/support-groups/mine', parentToken, 403);
    assert.deepEqual(await api('get', '/support-groups/mine', (await login(a.peer.email)).accessToken, 200), []);
    for (const who of [a.peer, b.student, a.outsider, a.parent]) {
      await as(tenant, who, 'metadata', async tx => assert.deepEqual(await tx.supportGroupAssignment.findMany(), []));
    }

    const map = await skills.mySkillMap(a.student);
    const scores = Object.fromEntries(map.subjects[0].skills.map(s => [s.skill.id, s.score]));
    assert.deepEqual(scores, { [base.id]: 100, [next.id]: 25 });
    assert.equal((await skills.childSkillMap(a.parent, a.student.sub)).subjects[0].skills.length, 2);

    const rule = await skills.createRule(a.teacher, { sectionSubjectId: a.assignment.id, skillId: next.id, threshold: 60, lessonId: a.lesson.id });
    assert.deepEqual((await skills.myLearningPath(a.student)).items.map(i => i.ruleId), [rule.id]);
    for (const [path, token] of [
      ['/me/learning-path', studentToken],
      ['/parent/children/' + a.student.sub + '/learning-path', parentToken],
    ]) {
      const result = await api('get', path, token, 200);
      assert.deepEqual(result.items.map(item => item.ruleId), [rule.id]);
    }

    const plan = await catchUp.create(a.teacher, { sectionSubjectId: a.assignment.id, studentId: a.student.sub, missedFrom: day(-1), missedTo: day(0), deadline: day(10), studyDays: [0, 1, 2, 3, 4, 5, 6] });
    assert.ok(plan.items.some(i => i.kind === 'LESSON' && i.lessonId === a.lesson.id));
    const ticked = await catchUp.markItem(a.student, plan.id, plan.items[0].id, true);
    assert.ok(ticked.items[0].doneAt);
    await assert.rejects(catchUp.markItem(a.peer, plan.id, plan.items[0].id, true), notFound);
    assert.equal((await catchUp.child(a.parent, a.student.sub)).length, 1);

    const offlinePath = '/lessons/' + a.lesson.id + '/offline-pack';
    assert.equal((await api('get', offlinePath, studentToken, 200)).available, true);
    const loadPack = () => api('post', offlinePath, studentToken, 201, {});
    const [offline, duplicatePack] = await Promise.all([loadPack(), loadPack()]);
    assert.equal(offline.id, duplicatePack.id);
    const offlineItem = offline.items[0];
    assert.equal(offlineItem.key, undefined);
    const syncPath = '/offline-packs/' + offline.id + '/sync';
    const selectionOffline = { questionId: offlineItem.id, optionId: offlineItem.options[0].id, helped: false };
    const progressOffline = await api('post', syncPath, studentToken, 201, { read: true, answers: [selectionOffline] });
    assert.equal(progressOffline.answered, 1);
    assert.deepEqual(await api('post', syncPath, studentToken, 201, { read: false, answers: [selectionOffline] }), progressOffline);
    await api('post', syncPath, (await login(a.peer.email)).accessToken, 404, { read: true, answers: [] });
    for (const who of [a.peer, b.student, a.teacher, a.parent]) {
      await as(tenant, who, 'metadata', async tx => assert.deepEqual(await tx.offlinePack.findMany(), []));
    }


    const scan = await api('post', '/support-alerts/scan', teacherToken, 200, { sectionSubjectId: a.assignment.id });
    const absence = scan.alerts.find(v => v.kind === 'REPEATED_ABSENCE');
    assert.equal(absence?.student.id, a.student.sub);
    assert.equal((await alerts.scan(a.teacher, a.assignment.id)).created, 0);
    assert.equal(absence.status, 'OPEN');
    const intervention = await api('post', '/interventions', teacherToken, 201, {
      sectionSubjectId: a.assignment.id, studentId: a.student.sub, alertId: absence.id, goal: 'Attend', actions: 'Call home',
    });
    assert.equal(intervention.status, 'PLANNED');
    assert.deepEqual((await api('get', '/support-alerts?status=ACKNOWLEDGED', adminToken, 200)).map(alert => alert.id), [absence.id]);
    await api('patch', '/interventions/' + intervention.id, adminToken, 200, { status: 'COMPLETED' });
    const plans = await api('get', '/interventions?status=COMPLETED', teacherToken, 200);
    assert.deepEqual(plans.map(plan => plan.id), [intervention.id]);
    assert.deepEqual(await alerts.list(b.teacher, {}), []);
    assert.equal((await schedule.scheduleCheck(a.teacher, a.assignment.id, day(0))).sameDay, 0);
  });

  await t.test('direct SQL without a proof sees and writes nothing', async () => {
    for (const table of TABLES) assert.deepEqual(await tenant.$queryRawUnsafe(`SELECT * FROM public.${table}`), [], table);
    await assert.rejects(tenant.$executeRaw`INSERT INTO public.skill_evidence (id, school_id, student_id, section_subject_id, assessment_id, earned, possible)
      VALUES (${randomUUID()}::uuid, ${a.school.id}::uuid, ${a.student.sub}::uuid, ${a.assignment.id}::uuid, ${evidenceAssessment.id}::uuid, 1, 1)`, denied);
    await assert.rejects(tenant.$executeRaw`UPDATE public.skill_evidence SET earned = 0`, denied);
    await assert.rejects(tenant.$executeRaw`UPDATE public.catch_up_plans SET student_id = ${a.peer.sub}::uuid`, denied);
    await assert.rejects(tenant.$executeRaw`DELETE FROM public.attendance_records`, denied);
    await assert.rejects(tenant.$executeRaw`INSERT INTO public.timetable_slots (id, school_id, section_subject_id, weekday, starts_at, ends_at)
      VALUES (${randomUUID()}::uuid, ${a.school.id}::uuid, ${a.assignment.id}::uuid, 2, '09:00', '09:45')`, denied);
  });

  await t.test('signed proofs grant only their own relationships', async () => {
    // A student can read only their own rows, never classmates'.
    await as(tenant, a.peer, 'metadata', async tx => {
      const rows = await tx.$queryRaw`SELECT student_id FROM public.attendance_records`;
      assert.deepEqual([...new Set(rows.map(r => r.student_id))], [a.peer.sub]);
      assert.deepEqual(await tx.$queryRaw`SELECT id FROM public.skill_evidence`, []);
      assert.deepEqual(await tx.$queryRaw`SELECT id FROM public.support_alerts`, []);
      assert.deepEqual(await tx.$queryRaw`SELECT id FROM public.devices`, []);
    });
    // A student cannot mark their own attendance or post as someone else.
    await assert.rejects(as(tenant, a.student, 'metadata', tx => tx.$executeRaw`INSERT INTO public.attendance_records (id, school_id, section_subject_id, student_id, date, status, recorded_by)
      VALUES (${randomUUID()}::uuid, ${a.school.id}::uuid, ${a.assignment.id}::uuid, ${a.student.sub}::uuid, ${day(-5)}::date, 'PRESENT', ${a.student.sub}::uuid)`), denied);
    await assert.rejects(as(tenant, a.student, 'metadata', tx => tx.$executeRaw`INSERT INTO public.discussions (id, school_id, section_subject_id, author_id, title, body)
      VALUES (${randomUUID()}::uuid, ${a.school.id}::uuid, ${a.assignment.id}::uuid, ${a.teacher.sub}::uuid, 'Forged', 'Forged')`), denied);
    // Progress only for published lessons of an enrolled class, and only for oneself.
    await assert.rejects(as(tenant, a.student, 'metadata', tx => tx.$executeRaw`INSERT INTO public.lesson_view_progress (id, school_id, lesson_id, student_id, progress)
      VALUES (${randomUUID()}::uuid, ${a.school.id}::uuid, ${a.lesson.id}::uuid, ${a.peer.sub}::uuid, 10)`), denied);
    // A student cannot close their own catch-up plan or alerts.
    assert.equal(await as(tenant, a.student, 'metadata', tx => tx.$executeRaw`UPDATE public.catch_up_plans SET status = 'CANCELLED'`), 0);
    // A teacher outside the class sees no class rows and cannot write them.
    await as(tenant, a.outsider, 'content-write', async tx => {
      for (const table of ['attendance_records', 'skill_evidence', 'catch_up_plans', 'support_alerts', 'intervention_plans', 'discussions']) assert.deepEqual(await tx.$queryRawUnsafe(`SELECT id FROM public.${table}`), [], table);
    });
    await assert.rejects(as(tenant, a.outsider, 'content-write', tx => tx.$executeRaw`INSERT INTO public.support_alerts (id, school_id, section_subject_id, student_id, kind, metric, period_key)
      VALUES (${randomUUID()}::uuid, ${a.school.id}::uuid, ${a.assignment.id}::uuid, ${a.student.sub}::uuid, 'LOW_SKILL', 1, 'forged')`), denied);
    // A proof for school A carries no authority over school B rows.
    await as(tenant, a.teacher, 'content-write', async tx => {
      assert.deepEqual(await tx.$queryRaw`SELECT id FROM public.timetable_slots WHERE school_id = ${b.school.id}::uuid`, []);
    }, undefined, { school: b.school.id });
    // A parent sees the linked child's rows, not the classmate's.
    await as(tenant, a.parent, 'read', async tx => {
      const rows = await tx.$queryRaw`SELECT DISTINCT student_id FROM public.attendance_records`;
      assert.deepEqual(rows.map(r => r.student_id), [a.student.sub]);
    }, a.student.sub);
    await as(tenant, a.parent, 'read', async tx => assert.deepEqual(await tx.$queryRaw`SELECT id FROM public.attendance_records`, []), a.peer.sub);
  });

  await t.test('release evidence must equal the stored marks', async () => {
    await assert.rejects(as(staffDb, a.teacher, 'staff-release', tx => tx.$executeRaw`INSERT INTO public.skill_evidence (id, school_id, student_id, section_subject_id, assessment_id, earned, possible)
      VALUES (${randomUUID()}::uuid, ${a.school.id}::uuid, ${a.peer.sub}::uuid, ${a.assignment.id}::uuid, ${evidenceAssessment.id}::uuid, 10, 10)`, evidenceAssessment.id), denied);
    await assert.rejects(as(staffDb, a.teacher, 'staff-release', tx => tx.$executeRaw`INSERT INTO public.skill_evidence (id, school_id, student_id, section_subject_id, assessment_id, earned, possible)
      VALUES (${randomUUID()}::uuid, ${a.school.id}::uuid, ${a.student.sub}::uuid, ${a.assignment.id}::uuid, ${evidenceAssessment.id}::uuid, 10, 10)`, evidenceAssessment.id), denied);
    await assert.rejects(as(staffDb, b.teacher, 'staff-release', tx => tx.$executeRaw`INSERT INTO public.skill_evidence (id, school_id, student_id, section_subject_id, assessment_id, earned, possible)
      VALUES (${randomUUID()}::uuid, ${a.school.id}::uuid, ${a.student.sub}::uuid, ${a.assignment.id}::uuid, ${evidenceAssessment.id}::uuid, 5.5, 10)`, evidenceAssessment.id, { school: a.school.id }), denied);
    await assert.rejects(staffDb.$executeRaw`SELECT * FROM public.skill_evidence`, denied);
  });

  await t.test('push targets and section load reveal nothing outside their purpose', async () => {
    await as(tenant, a.teacher, 'metadata', async tx => {
      const ids = (await tx.$queryRaw`SELECT id FROM public.notifications`).map(n => n.id);
      // Rows written by earlier transactions never yield push tokens.
      assert.deepEqual(await tx.$queryRaw`SELECT * FROM wasl_support.push_targets(${a.school.id}::uuid, ${ids}::uuid[])`, []);
    });
    const load = await as(tenant, a.student, 'metadata', tx => tx.$queryRaw`SELECT same_day, same_week FROM wasl_support.section_load(${a.school.id}::uuid, ${a.assignment.id}::uuid, ${day(0)}::date)`);
    assert.deepEqual(load, [{ same_day: 0, same_week: 0 }]);
    await assert.rejects(academicDb.$executeRaw`DELETE FROM public.discussions`, denied);
  });

  await t.test('school suspension blocks fresh and existing school administrator sessions until reactivation', async () => {
    const platformPassword = process.env.WASL_LAB_PLATFORM_PASSWORD;
    assert.ok(platformPassword, 'Disposable platform credentials are required');
    const platformToken = (await login(platform.email, platformPassword)).accessToken;
    const schoolPath = '/admin/schools/' + a.school.id;
    const overview = '/school/academic-overview';
    assert.equal((await api('get', overview, adminToken, 200)).school.id, a.school.id);
    assert.equal((await api('patch', schoolPath, platformToken, 200, { active: false })).active, false);
    await login(a.admin.email, password, 401);
    await api('get', overview, adminToken, 401);
    assert.equal((await api('patch', schoolPath, platformToken, 200, { active: true })).active, true);
    const restored = await login(a.admin.email);
    assert.equal(restored.user.activeSchoolId, a.school.id);
    assert.equal((await api('get', overview, restored.accessToken, 200)).school.id, a.school.id);
  });

});
