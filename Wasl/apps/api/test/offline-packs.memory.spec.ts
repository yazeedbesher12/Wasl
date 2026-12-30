import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bearer, createMemoryApp, developmentId as id, login } from './memory-harness';

describe('Offline learning packs', () => {
  let app: INestApplication;
  beforeAll(async () => { app = await createMemoryApp(); await app.listen(0, '127.0.0.1'); });
  afterAll(async () => { await app.close(); });

  it('downloads approved practice without keys and syncs partial progress safely', async () => {
    const token = async (n: string) => bearer((await login(app, n + '@wasl.test')).accessToken);
    const teacher = await token('teacher1'), student = await token('student1'), foreign = await token('student2');
    const call = (who: string, path: string, body?: object) =>
      request(app.getHttpServer())[body ? 'post' : 'get']('/api/v1/' + path).set('Authorization', who).send(body);
    const path = 'lessons/' + id(408) + '/offline-pack';
    expect((await call(student, path).expect(200)).body.available).toBe(false);
    const skill = (await call(teacher, 'skills', { subjectId: id(404), nameEn: 'Fractions', nameAr: 'الكسور' }).expect(201)).body.id;
    const setup = { sectionSubjectId: id(405), unitId: id(407), bankId: id(701), targetIds: [skill], limit: 2,
      items: [{ id: id(711), skillId: skill, difficulty: 2, hint: 'Count on a number line.' }] };
    await call(teacher, 'adaptive', { ...setup, mode: 'DIAGNOSTIC' }).expect(201);
    await call(student, path, {}).expect(404);
    const practice = (await call(teacher, 'adaptive', { ...setup, mode: 'PRACTICE' }).expect(201)).body;
    const [first, retry] = await Promise.all([call(student, path, {}), call(student, path, {})]);
    expect(first.status).toBe(201);
    expect(retry.body.id).toBe(first.body.id);
    const pack = first.body;
    expect(pack).toMatchObject({ lessonId: id(408), studentId: id(112), items: [{ id: id(711), hint: 'Count on a number line.' }] });
    expect(pack.body).toContain('Fictional published lesson content');
    expect(JSON.stringify(pack)).not.toMatch(/isCorrect|sealedSetup|snapshot|"key"/);
    const item = pack.items[0];
    const four = item.options.find((o: { text: string }) => o.text === 'Four').id;
    const five = item.options.find((o: { text: string }) => o.text === 'Five').id;
    const route = 'offline-packs/' + pack.id + '/sync';
    const answer = { questionId: item.id, optionId: four, helped: true };
    await call(foreign, route, { read: true, answers: [answer] }).expect(404);
    await call(student, route, { read: false, answers: [{ ...answer, questionId: id(999) }] }).expect(400);
    const partial = (await call(student, route, { read: false, answers: [answer] }).expect(201)).body;
    expect(partial).toEqual({ read: false, answered: 1, correct: 1, total: 1 });
    const synced = (await call(student, route, { read: true, answers: [] }).expect(201)).body;
    expect(synced).toEqual({ ...partial, read: true });
    expect((await call(student, path, {}).expect(201)).body.progress).toEqual({ answers: [answer], result: synced });
    expect((await call(student, route, { read: false, answers: [answer] }).expect(201)).body).toEqual(synced);
    await call(student, route, { read: true, answers: [{ ...answer, optionId: five }] }).expect(409);
    const progress = (await call(student, 'me/progress').expect(200)).body;
    expect(progress.find((p: { lessonId: string }) => p.lessonId === id(408)).progress).toBe(100);
    const adaptive = (await call(student, 'adaptive').expect(200)).body;
    expect(adaptive.activities.find((a: { id: string }) => a.id === practice.id).progress).toEqual([]);
  });
});
