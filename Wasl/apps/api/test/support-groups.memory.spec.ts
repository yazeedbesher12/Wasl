import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bearer, createMemoryApp, developmentId as id, login, TEST_PASSWORD } from './memory-harness';

describe('Suggested support groups', () => {
  let app: INestApplication;
  beforeAll(async () => { app = await createMemoryApp(); await app.listen(0, '127.0.0.1'); });
  afterAll(async () => { await app.close(); });

  it('groups similar adaptive results and assigns only after teacher selection', async () => {
    const auth = async (name: string) => bearer((await login(app, name + '@wasl.test')).accessToken);
    const teacher = await auth('teacher1');
    const student = await auth('student1');
    const admin = await auth('admin1');
    const call = (token: string, path: string, body?: object) =>
      request(app.getHttpServer())[body ? 'post' : 'get']('/api/v1/' + path).set('Authorization', token).send(body);
    const peer = (await call(admin, 'users', { email: 'group-peer@wasl.test', fullName: 'Group peer', password: TEST_PASSWORD, role: 'STUDENT' }).expect(201)).body.user;
    await call(admin, 'enrollments', { sectionId: id(403), studentId: peer.id }).expect(201);
    const peerToken = await auth('group-peer');
    const skill = (await call(teacher, 'skills', { subjectId: id(404), nameEn: 'Fractions', nameAr: 'الكسور' }).expect(201)).body.id;
    await call(teacher, 'path-rules', { sectionSubjectId: id(405), skillId: skill, lessonId: id(408), threshold: 80 }).expect(201);
    const correct = new Map<string, string>();
    const items = [];
    for (let i = 0; i < 3; i++) {
      const q = (await call(teacher, 'question-banks/' + id(701) + '/questions', {
        type: 'MULTIPLE_CHOICE', points: 1, text: 'Fraction exercise ' + i,
        options: [{ text: 'Right', isCorrect: true }, { text: 'Wrong', isCorrect: false }],
      }).expect(201)).body;
      correct.set(q.id, q.options.find((o: { isCorrect: boolean }) => o.isCorrect).id);
      items.push({ id: q.id, skillId: skill, difficulty: 2 });
    }
    const published = (await call(teacher, 'adaptive', { sectionSubjectId: id(405), unitId: id(407), bankId: id(701),
      targetIds: [skill], mode: 'DIAGNOSTIC', limit: 3, items }).expect(201)).body.id;
    const preview = 'support-groups/' + id(405);
    expect((await call(teacher, preview).expect(200)).body.suggestions).toEqual([]);
    for (const token of [student, peerToken]) {
      let p = (await call(token, 'adaptive/' + published + '/start', {}).expect(200)).body;
      for (let j = 0; j < 3; j++) {
        p = (await call(token, 'adaptive/' + published + '/answer', { questionId: p.current.id,
          optionId: p.current.options.find((o: { id: string }) => o.id !== correct.get(p.current.id)).id }).expect(200)).body;
      }
    }
    const group = (await call(teacher, preview).expect(200)).body.suggestions[0];
    expect(group).toMatchObject({ skill: { id: skill }, level: 'weak', recommendedLessonIds: [id(408)] });
    expect(group.students.map((s: { student: { id: string } }) => s.student.id)).toEqual(expect.arrayContaining([id(112), peer.id]));
    expect((await call(student, 'support-groups/mine').expect(200)).body).toEqual([]);
    await call(student, preview).expect(403);
    await call(await auth('teacher2'), preview).expect(404);
    const body = { skillId: skill, lessonId: id(408), studentIds: [id(112)] };
    await call(teacher, preview + '/assign', { ...body, lessonId: id(508) }).expect(404);
    await call(teacher, preview + '/assign', { ...body, studentIds: [...body.studentIds, id(122)] }).expect(400);
    await call(teacher, preview + '/assign', body).expect(201);
    await call(teacher, preview + '/assign', body).expect(201);
    const rows = (await call(student, 'support-groups/mine').expect(200)).body;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ skill: { id: skill }, lesson: { id: id(408) } });
    expect((await call(peerToken, 'support-groups/mine').expect(200)).body).toEqual([]);
  });
});
