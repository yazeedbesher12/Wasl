const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const request = require('supertest');
const { bearer, createMemoryApp, developmentId, login } = require('./memory-harness.ts');

const lessonId = developmentId(408);
let app;

before(async () => {
  assert.ok(process.env.WASL_AI_URL, 'Start the FastAPI test fixture and set WASL_AI_URL');
  app = await createMemoryApp();
});

after(async () => app?.close());

test('student receives a mapped citation from FastAPI over HTTP', async () => {
  const student = await login(app, 'student1@wasl.test');
  const response = await request(app.getHttpServer())
    .post('/api/v1/ai/tutor/ask')
    .set('Authorization', bearer(student.accessToken))
    .send({ sectionSubjectId: developmentId(405), lessonId, question: 'Explain the published lesson.' });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.deepEqual(response.body, {
    answer: 'Answer from the published lesson.',
    grounded: true,
    citations: [{ lessonId, title: 'Introduction', quote: 'Fictional published lesson content.' }],
    usage: { used: 1, limit: 40 },
  });
});

test('diagnostic remediation passes through the real FastAPI tutor and preserves the original result', async () => {
  const teacher = await login(app, 'teacher1@wasl.test');
  const student = await login(app, 'student1@wasl.test');
  async function post(actor, route, data) {
    const res = await request(app.getHttpServer()).post('/api/v1/' + route).set('Authorization', bearer(actor.accessToken)).send(data);
    assert.ok(res.status === 200 || res.status === 201, route + ' ' + res.status);
    return res.body;
  }
  const skill = await post(teacher, 'skills', { subjectId: developmentId(404), nameEn: 'Addition', nameAr: 'الجمع' });
  const fresh = await post(teacher, 'question-banks/' + developmentId(701) + '/questions', {
    type: 'MULTIPLE_CHOICE', text: 'How much is three plus three?', points: 1,
    options: [{ text: 'Six', isCorrect: true }, { text: 'Eight', isCorrect: false }],
  });
  const pool = await post(teacher, 'adaptive', { sectionSubjectId: developmentId(405), unitId: developmentId(407),
    bankId: developmentId(701), targetIds: [skill.id], mode: 'DIAGNOSTIC', limit: 1,
    items: [{ id: developmentId(711), skillId: skill.id, difficulty: 2 }, { id: fresh.id, skillId: skill.id, difficulty: 1 }] });
  const step = (name, data = {}) => post(student, 'adaptive/' + pool.id + '/' + name, data);
  const start = await step('start');
  assert.equal(start.coaching, undefined);
  const end = await step('answer', { questionId: start.current.id, optionId: developmentId(731) });
  await step('explain', { action: 'start', locale: 'en', revision: end.coaching.revision });
  const taught = await step('start');
  assert.equal(taught.coaching.message.text, 'Answer from the published lesson.');
  assert.equal(taught.coaching.lessons[0].id, lessonId);
  await step('check', { revision: taught.coaching.revision });
  const check = (await step('start')).coaching.check;
  assert.equal(check.id, fresh.id);
  await step('check/answer', { questionId: check.id, optionId: check.options.find(o => o.text === 'Six').id });
  const final = await step('start');
  assert.deepEqual(final.report, end.report);
  assert.equal(final.supportHistory[0].last, 'independent');
});

test('teacher receives a question draft normalized by FastAPI over HTTP', async () => {
  const teacher = await login(app, 'teacher1@wasl.test');
  const response = await request(app.getHttpServer())
    .post('/api/v1/ai/teacher/questions')
    .set('Authorization', bearer(teacher.accessToken))
    .send({ lessonIds: [lessonId], count: 1, types: ['TRUE_FALSE'] });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.deepEqual(response.body, {
    questions: [{
      type: 'TRUE_FALSE',
      text: 'This question is based on the lesson.',
      points: 1,
      options: [{ text: 'True', isCorrect: true }, { text: 'False', isCorrect: false }],
      explanation: 'The source is the published lesson.',
      lessonId,
    }],
    usage: { used: 1, limit: 40 },
  });
});
