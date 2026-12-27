import type { INestApplication } from '@nestjs/common';
import type { AdaptiveSetup, AdaptiveProgress } from '@wasl/shared';
import request from 'supertest';
import { bearer, createMemoryApp, developmentId as id, login, TEST_PASSWORD } from './memory-harness';

describe('Fictional unit: Foundations — sums and doubles', () => {
  let app: INestApplication;
  const tokens: Record<string, string> = {};
  const call = (who: string, path: string, body?: object, method: 'get' | 'post' | 'patch' = body ? 'post' : 'get') =>
    request(app.getHttpServer())[method]('/api/v1/' + path).set('Authorization', tokens[who]).send(body);
  const keys = new Map<string, string>();
  let setup: AdaptiveSetup;
  let peer: string;
  let doubles: string;
  beforeAll(async () => {
    app = await createMemoryApp();
    await app.listen(0, '127.0.0.1');
    for (const [name, email] of Object.entries({ teacher: 'teacher1', student: 'student1', parent: 'parent',
      admin: 'admin1', other: 'student2', outside: 'teacher2' }))
      tokens[name] = bearer((await login(app, email + '@wasl.test')).accessToken);
    const email = 'sami@wasl.test';
    peer = (await call('admin', 'users', { email, fullName: 'Sami Demo', role: 'STUDENT', password: TEST_PASSWORD }).expect(201)).body.user.id;
    tokens.peer = bearer((await login(app, email)).accessToken);
    await call('admin', 'enrollments', { studentId: peer, sectionId: id(403) }).expect(201);
    const skill = async (nameEn: string, nameAr: string, prerequisiteIds: string[]) =>
      (await call('teacher', 'skills', { subjectId: id(404), nameEn, nameAr, prerequisiteIds }).expect(201)).body.id;
    const sums = await skill('Sums', 'الجمع', []);
    doubles = await skill('Doubles', 'المضاعفة', [sums]);
    setup = { sectionSubjectId: id(405), bankId: id(701), unitId: id(407), targetIds: [sums], mode: 'DIAGNOSTIC', limit: 4, items: [] };
    for (const [i, n] of [3, 4, 5, 1, 28, 9].entries()) {
      const q = (await call('teacher', 'question-banks/' + id(701) + '/questions', {
        type: 'MULTIPLE_CHOICE', points: 1, text: n + ' + ' + n + ' = ?',
        options: [{ text: String(n * 2), isCorrect: true }, { text: String(n + 2), isCorrect: false }],
      }).expect(201)).body;
      keys.set(q.id, q.options.find((o: { isCorrect: boolean }) => o.isCorrect).id);
      setup.items.push({ id: q.id, skillId: i === 5 ? doubles : sums, difficulty: [2, 2, 2, 1, 3, 2][i], hint: 'Count on from the first number' });
    }
  }, 30000);
  afterAll(async () => { await app?.close(); });
  const publish = async (patch: Partial<AdaptiveSetup> = {}) =>
    'adaptive/' + (await call('teacher', 'adaptive', { ...setup, items: setup.items.slice(0, 5), ...patch }).expect(201)).body.id;
  function answer(p: AdaptiveProgress, right: boolean) {
    const q = p.current!;
    return { questionId: q.id, optionId: q.options.find(o => (o.id === keys.get(q.id)) === right)!.id };
  }

  it('branches after three observations, resumes and serializes retries without changing official records', async () => {
    const before = (await call('student', 'me/skills').expect(200)).body;
    const grades = (await call('student', 'me/grades').expect(200)).body;
    const path = await publish();
    const starts = await Promise.all([1, 2].map(() => call('student', path + '/start', {}).expect(200)));
    let a = starts[0].body;
    expect(starts[1].body).toEqual(a);
    let b = (await call('peer', path + '/start', {}).expect(200)).body;
    expect(JSON.stringify(a)).not.toMatch(/isCorrect|key|hint|Count on|28 \+ 28/);
    await call('student', path + '/help', { questionId: a.current.id }).expect(400);
    await call('student', path + '/answer', { questionId: a.current.id, optionId: id(730) }).expect(400);
    const seen = new Set();
    for (let i = 0; i < 3; i++) {
      expect(a.current).toEqual(b.current);
      seen.add(a.current.id);
      const retry = await Promise.all([1, 2].map(() => call('student', path + '/answer', answer(a, true)).expect(200)));
      expect(retry[1].body).toEqual(retry[0].body);
      await call('student', path + '/answer', answer(a, false)).expect(409);
      a = retry[0].body;
      expect(a.answered).toBe(i + 1);
      expect((await call('student', path + '/start', {})).body).toEqual(a);
      b = (await call('peer', path + '/answer', answer(b, false)).expect(200)).body;
    }
    expect(seen.size).toBe(3);
    expect(a.current.text).toBe('28 + 28 = ?');
    expect(b.current.text).toBe('1 + 1 = ?');
    for (const [who, p, right, finding] of [['student', a, true, 'mastered'], ['peer', b, false, 'foundation']] as const) {
      const final = (await call(who, path + '/answer', answer(p, right)).expect(200)).body;
      expect(final.report[0]).toMatchObject({ finding, total: 4, lessons: [{ id: id(408) }] });
      expect(final.current).toBeUndefined();
    }
    expect((await call('student', 'me/skills')).body).toEqual(before);
    expect((await call('student', 'me/grades')).body).toEqual(grades);
    expect((await call('teacher', 'adaptive')).body.activities[0].progress).toHaveLength(2);
    expect((await call('student', 'adaptive')).body.activities[0].progress).toHaveLength(1);
    const child = (student: string, school = id(1)) => 'adaptive/children/' + student + '?schoolId=' + school;
    expect((await call('parent', child(id(112))).expect(200)).body.activities[0].progress).toHaveLength(1);
    await call('parent', child(peer)).expect(404);
    await call('parent', child(id(112), id(2))).expect(404);
    await call('parent', path + '/start', {}).expect(403);
    await call('other', path + '/start', {}).expect(404);
    expect((await call('outside', 'adaptive')).body.activities).toEqual([]);
    await call('outside', 'adaptive', setup).expect(404);
    await call('student', 'adaptive', setup).expect(403);
  });

  it('records assistance before returning a hint, snapshots question text and covers prerequisites first', async () => {
    const path = await publish({ targetIds: [doubles], mode: 'PRACTICE', items: setup.items });
    let p = (await call('student', path + '/start', {}).expect(200)).body;
    expect(p.current.id).not.toBe(setup.items[5].id);
    await call('teacher', 'questions/' + p.current.id, { text: 'Edited prompt' }, 'patch').expect(200);
    expect((await call('student', path + '/start', {})).body).toEqual(p);
    for (let i = 0; i < 3; i++) {
      const help = { questionId: p.current.id };
      await call('student', path + '/help', help).expect(200);
      expect((await call('student', path + '/start', {})).body.current.hint).toContain('Count');
      p = (await call('student', path + '/answer', answer(p, true)).expect(200)).body;
    }
    expect(p.current.id).toBe(setup.items[5].id);
    const end = (await call('student', path + '/answer', answer(p, true)).expect(200)).body;
    expect(end.report[0]).toMatchObject({ assisted: 3, independent: 0, finding: 'practice' });
    expect(end.report[1].finding).toBe('insufficient');
  });

  it('handles missing content, invalid limits and duplicate questions explicitly', async () => {
    for (const patch of [{ items: [] }, { limit: 51 }, { items: [setup.items[0], setup.items[0]] }])
      await call('teacher', 'adaptive', { ...setup, ...patch }).expect(400);
    const path = await publish({ targetIds: [doubles], items: [setup.items[0]] });
    const p = (await call('student', path + '/start', {})).body;
    const end = (await call('student', path + '/answer', answer(p, false)).expect(200)).body;
    expect(end.stop).toBe('exhausted');
    expect(end.report.map((r: { finding: string }) => r.finding)).toEqual(['insufficient', 'insufficient']);
    expect(end.report[1].available).toBe(0);
    await call('admin', 'enrollments/' + id(406), { status: 'WITHDRAWN' }, 'patch').expect(200);
    await call('student', path + '/start', {}).expect(404);
    expect((await call('parent', 'adaptive/children/' + id(112) + '?schoolId=' + id(1))).body.activities).toEqual([]);
  });
});
