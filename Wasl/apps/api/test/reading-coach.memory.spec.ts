import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bearer, createMemoryApp, developmentId as id, login } from './memory-harness';

describe('English reading coach', () => {
  let app: INestApplication;
  beforeAll(async () => { app = await createMemoryApp(); await app.listen(0, '127.0.0.1'); });
  afterAll(async () => { await app.close(); });

  it('identifies missed and substituted words, persists improvement and scopes teacher review', async () => {
    const token = async (n: string) => bearer((await login(app, n + '@wasl.test')).accessToken);
    const teacher = await token('teacher1'), student = await token('student1'), outsider = await token('teacher2');
    const call = (who: string, path: string, body?: object) =>
      request(app.getHttpServer())[body ? 'post' : 'get']('/api/v1/' + path).set('Authorization', who).send(body);
    const path = 'lessons/' + id(408) + '/reading-coach';
    expect((await call(student, path).expect(200)).body.passage).toBeNull();
    await call(teacher, path, { text: 'القراءة باللغة العربية' }).expect(400);
    await call(student, path, { text: 'I study English' }).expect(403);
    const passage = (await call(teacher, path, { text: 'The curious student reads every morning.' }).expect(201)).body;
    await call(outsider, path).expect(404);
    const { attemptId } = (await call(student, path).expect(200)).body;
    const body = { passageId: passage.id, attemptId, transcript: 'The student reads each morning' };
    const attempt = (await call(student, path + '/attempts', body).expect(201)).body;
    expect(attempt).toMatchObject({ matched: 4, total: 6, words: [{ word: 'curious' }, { word: 'every', heard: 'each' }] });
    expect((await call(student, path + '/attempts', body).expect(201)).body).toEqual(attempt);
    const again = (await call(student, path).expect(200)).body;
    expect(again.attempts).toHaveLength(1);
    await call(student, path + '/attempts', { ...body, attemptId: again.attemptId, transcript: passage.text }).expect(201);
    expect((await call(student, path).expect(200)).body.attempts.map((a: { matched: number }) => a.matched)).toEqual([6, 4]);
    expect((await call(teacher, path).expect(200)).body.learners[0]).toMatchObject({ id: id(112), attempt: { matched: 6 } });
    await call(teacher, path, { text: 'This is a new passage.' }).expect(201);
    await call(student, path + '/attempts', body).expect(409);
  });
});
