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
