import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bearer, createMemoryApp, developmentId as id, login } from './memory-harness';

describe('Lesson experiments', () => {
  let app: INestApplication;
  beforeAll(async () => { app = await createMemoryApp(); await app.listen(0, '127.0.0.1'); });
  afterAll(async () => { await app.close(); });

  it('publishes by class, computes results, keeps retries stable and protects learner submissions', async () => {
    const token = async (n: string) => bearer((await login(app, n + '@wasl.test')).accessToken);
    const teacher = await token('teacher1'), student = await token('student1'), other = await token('student2');
    const call = (who: string, path: string, body?: object) =>
      request(app.getHttpServer())[body ? 'post' : 'get']('/api/v1/' + path).set('Authorization', who).send(body);
    const path = 'lessons/' + id(408) + '/experiment';
    expect((await call(student, path).expect(200)).body.experiment).toBeNull();
    await call(student, path, { kind: 'line', instruction: '' }).expect(403);
    const published = (await call(teacher, path, { kind: 'spring', instruction: 'Compare forces' }).expect(201)).body.id;
    await call(other, path).expect(404);
    const body = { experimentId: published, prediction: 3, explanation: 'Double the force at the same constant doubles the extension.',
      observations: [{ input: 4, factor: 2 }, { input: 8, factor: 2 }] };
    await call(student, path + '/attempts', { ...body, observations: [body.observations[0], body.observations[0]] }).expect(400);
    await call(student, path + '/attempts', { ...body, observations: [{ input: 4, factor: 0 }, body.observations[1]] }).expect(400);
    const [first, retry] = await Promise.all([call(student, path + '/attempts', body), call(student, path + '/attempts', body)]);
    expect(first.status).toBe(201);
    expect(retry.body).toEqual(first.body);
    expect(first.body).toMatchObject({ reference: 2, values: [2, 4], prediction: 3 });
    await call(student, path + '/attempts', { ...body, prediction: 2 }).expect(409);
    expect((await call(student, path).expect(200)).body).toMatchObject({ result: first.body });
    expect((await call(teacher, path).expect(200)).body.learners[0]).toMatchObject({ id: id(112), result: first.body });
    await call(teacher, path, { kind: 'line', instruction: '' }).expect(201);
    await call(student, path + '/attempts', body).expect(409);
    expect((await call(student, path).expect(200)).body.result).toBeUndefined();
  });
});
