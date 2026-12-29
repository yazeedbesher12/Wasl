import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bearer, createMemoryApp, developmentId as id, login } from './memory-harness';

describe('Interactive lesson video', () => {
  let app: INestApplication;
  beforeAll(async () => { app = await createMemoryApp(); await app.listen(0, '127.0.0.1'); });
  afterAll(async () => { await app.close(); });

  it('branches into remediation, resumes, rejects stale answers and reports comprehension separately', async () => {
    const token = async (n: string) => bearer((await login(app, n + '@wasl.test')).accessToken);
    const teacher = await token('teacher1');
    const student = await token('student1');
    const foreign = await token('student2');
    const call = (who: string, path: string, body?: object) =>
      request(app.getHttpServer())[body ? 'post' : 'get']('/api/v1/' + path).set('Authorization', who).send(body);
    const route = 'lessons/' + id(408) + '/video';
    const point = { second: 15, question: { prompt: 'What is half of ten?', options: ['Five', 'Ten'], correct: 0 },
      explanation: 'Divide ten into two equal parts.', clipUrl: 'https://example.test/help.mp4',
      practice: { prompt: 'What is half of eight?', options: ['Eight', 'Four'], correct: 1 } };
    const setup = { url: 'https://example.test/lesson.mp4', checkpoints: [point, { ...point, second: 30 }] };

    expect((await call(student, route).expect(200)).body).toEqual({ video: null });
    await call(student, route, setup).expect(403);
    await call(teacher, route, { ...setup, url: 'javascript:alert(1)' }).expect(400);
    await call(teacher, route, { ...setup, checkpoints: [point, point] }).expect(400);
    await call(teacher, route, { ...setup, checkpoints: [{ ...point, question: { ...point.question, correct: 4 } }] }).expect(400);
    const { version } = (await call(teacher, route, setup).expect(201)).body;
    expect((await call(teacher, route, setup).expect(201)).body.version).toBe(version);
    await call(foreign, route).expect(404);
    const first = (await call(student, route).expect(200)).body.video;
    expect(first.point).toEqual({ index: 0, second: 15, stage: 'question', question: { prompt: point.question.prompt, options: point.question.options } });
    await call(student, route + '/finish', { version }).expect(409);
    await call(student, route + '/answer', { version, index: 1, stage: 'question', option: 0 }).expect(409);
    await call(student, route + '/answer', { version, index: 0, stage: 'question', option: 5 }).expect(400);

    const wrong = { version, index: 0, stage: 'question', option: 1 };
    const [answer, duplicate] = await Promise.all([call(student, route + '/answer', wrong), call(student, route + '/answer', wrong)]);
    expect(answer.status).toBe(200);
    expect(duplicate.body).toEqual(answer.body);
    expect(answer.body.point).toMatchObject({ stage: 'practice', explanation: point.explanation, clipUrl: point.clipUrl });
    expect(answer.body.point.question.correct).toBeUndefined();
    expect((await call(student, route).expect(200)).body.video).toEqual(answer.body);
    await call(student, route + '/answer', { ...wrong, option: 0 }).expect(409);
    const next = (await call(student, route + '/answer', { ...wrong, stage: 'practice' }).expect(200)).body;
    expect(next).toMatchObject({ resumeAt: 15, point: { index: 1, stage: 'question' }, feedback: { correct: true, practice: true } });
    await call(student, route + '/answer', { ...wrong, index: 1, option: 0 }).expect(200);
    const report = (await call(teacher, route).expect(200)).body.video;
    expect(report.learners[0]).toMatchObject({ answered: 2, correct: 1, complete: false });
    expect(report.points[0]).toMatchObject({ answered: 1, correct: 0, practiceAnswered: 1, practiceCorrect: 1 });
    expect((await call(student, route + '/finish', { version }).expect(200)).body.complete).toBe(true);
    expect((await call(teacher, route).expect(200)).body.video.learners[0].complete).toBe(true);
    await call(teacher, route, { ...setup, url: 'https://example.test/revised.mp4' }).expect(201);
    await call(student, route + '/finish', { version }).expect(409);
    expect((await call(student, route).expect(200)).body.video).toMatchObject({ answered: 0, correct: 0, complete: false });
  });
});
