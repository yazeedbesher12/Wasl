import { BadGatewayException, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AiClient } from '../src/ai/ai.client';
import { bearer, createMemoryApp, developmentId as id, login } from './memory-harness';

describe('Adaptive explanations and follow-up practice', () => {
  let app: INestApplication;
  const tokens: Record<string, string> = {};
  const call = (who: string, path: string, body?: object, method: 'post' | 'get' | 'put' | 'patch' = body ? 'post' : 'get') =>
    request(app.getHttpServer())[method]('/api/v1/' + path).set('Authorization', tokens[who]).send(body);
  const generation = jest.fn(async (_path: string, _input: unknown) => ({
    answer: 'How could you split this into equal groups?', grounded: true,
    citations: [{ sourceId: id(408), quote: 'Fictional published lesson content.', title: 'Ignore this' }],
    usage: { inputTokens: 10, outputTokens: 5 },
  }));
  const picks = new Map<string, string>();
  let number = 0;
  async function publish(mode: string, limit: number, prerequisite = false) {
    const index = ++number;
    const create = async (name: string, prerequisiteIds: string[]) => (await call('teacher', 'skills', {
      nameEn: name + index, nameAr: 'مهارة ' + name + index, subjectId: id(404), prerequisiteIds,
    }).expect(201)).body.id;
    const base = await create('Grouping', []);
    const target = prerequisite ? await create('Division', [base]) : base;
    await call('teacher', 'path-rules', { sectionSubjectId: id(405), skillId: base, lessonId: id(408), threshold: 70 }).expect(201);
    const items = [];
    for (let j = 0; j < 7; j++) {
      const q = (await call('teacher', 'question-banks/' + id(701) + '/questions', {
        type: 'MULTIPLE_CHOICE', points: 1, text: 'Private question ' + index + '-' + j,
        options: [{ text: 'Secret choice', isCorrect: true }, { text: 'Other choice', isCorrect: false }],
      }).expect(201)).body;
      picks.set(q.id, q.options.find((o: { isCorrect: boolean }) => o.isCorrect).id);
      items.push({ id: q.id, skillId: j === 6 ? target : base, difficulty: 2, hint: 'Teacher hint' });
    }
    const published = (await call('teacher', 'adaptive', { mode, limit, targetIds: [target], items,
      sectionSubjectId: id(405), bankId: id(701), unitId: id(407) }).expect(201)).body;
    return { path: 'adaptive/' + published.id, base };
  }
  const resume = async (path: string) => (await call('student', path + '/start', {}).expect(200)).body;
  const choose = (q: { id: string; options: { id: string }[] }, correct: boolean) =>
    ({ questionId: q.id, optionId: q.options.find(o => (o.id === picks.get(q.id)) === correct)!.id });
  const explain = async (path: string, action = 'recommended') => {
    const { coaching } = await resume(path);
    await call('student', path + '/explain', { revision: coaching.revision, action, locale: 'en' }).expect(200);
    return resume(path);
  };
  const check = async (path: string) => {
    const { coaching } = await resume(path);
    await call('student', path + '/check', { revision: coaching.revision }).expect(200);
    return (await resume(path)).coaching.check;
  };
  beforeAll(async () => {
    app = await createMemoryApp();
    await app.listen(0, '127.0.0.1');
    const client = app.get(AiClient);
    jest.spyOn(client, 'enabled', 'get').mockReturnValue(true);
    jest.spyOn(client, 'post').mockImplementation(generation);
    for (const [who, email] of Object.entries({ student: 'student1', parent: 'parent', teacher: 'teacher1', foreign: 'student2' }))
      tokens[who] = bearer((await login(app, email + '@wasl.test')).accessToken);
  });
  afterAll(async () => { await app?.close(); });

  it('diagnoses a prerequisite gap, cites an authorized lesson, checks independently and preserves official evidence', async () => {
    const { path, base } = await publish('DIAGNOSTIC', 3, true);
    const before = (await call('student', 'me/skills')).body;
    let p = await resume(path);
    const seen: string[] = [];
    expect(p.coaching).toBeUndefined();
    await call('student', path + '/explain', { action: 'hint', locale: 'en', revision: 0 }).expect(403);
    await call('student', 'ai/tutor/ask', { sectionSubjectId: id(405), question: 'Help' }).expect(403);
    expect(generation).not.toHaveBeenCalled();
    for (let i = 0; i < 3; i++) {
      seen.push(p.current.id);
      p = (await call('student', path + '/answer', choose(p.current, false)).expect(200)).body;
    }
    expect(p.coaching).toMatchObject({ prerequisite: true, skill: { id: base }, recommended: 'foundation' });
    const taught = await explain(path);
    expect(taught.report).toEqual(p.report);
    expect(taught.coaching.message).toMatchObject({ fallback: false, level: 'foundation' });
    expect(taught.coaching.lessons).toEqual([{ id: id(408), title: 'Introduction' }]);
    expect(generation.mock.calls[0][1]).toMatchObject({ sources: [{ id: id(408) }], support: { level: 'foundation' } });
    expect(JSON.stringify(generation.mock.calls)).not.toMatch(/Private question|Secret choice|isCorrect|Teacher draft|Teacher hint/);
    const q = await check(path);
    expect(seen).not.toContain(q.id);
    expect(JSON.stringify(q)).not.toMatch(/isCorrect|key|hint/);
    expect((await resume(path)).coaching.check).toEqual(q);
    const reply = () => call('student', path + '/check/answer', choose(q, true)).expect(200);
    await Promise.all([reply(), reply()]);
    await call('student', path + '/check/answer', choose(q, false)).expect(409);
    const finished = await resume(path);
    expect(finished.report).toEqual(p.report);
    expect(finished.supportHistory[0]).toMatchObject({ checks: 1, independent: 1, assisted: 0 });
    expect((await call('student', 'me/skills')).body).toEqual(before);
    for (const [who, url] of [['teacher', 'adaptive'], ['parent', 'adaptive/children/' + id(112) + '?schoolId=' + id(1)]]) {
      const progress = (await call(who, url).expect(200)).body.activities[0].progress[0];
      expect(progress.supportHistory[0]).toMatchObject({ misses: 3, levels: ['foundation'], independent: 1 });
      expect(progress.coaching).toBeUndefined();
    }
    await call('foreign', path + '/explain', { action: 'hint', locale: 'en', revision: 0 }).expect(404);
    await call('parent', path + '/check', { revision: 0 }).expect(403);
    await call('parent', 'adaptive/children/' + id(122) + '?schoolId=' + id(1)).expect(404);
  });

  it('uses progressive help, tracks assisted checks and returns to the same practice question', async () => {
    const { path } = await publish('PRACTICE', 2);
    const start = await resume(path);
    for (const [action, level] of [['start', 'guide'], ['recommended', 'hint'], ['example', 'example'],
      ['simpler', 'foundation'], ['less', 'example']]) {
      const next = await explain(path, action);
      expect(next.coaching.message.level).toBe(level);
      expect(next.answered).toBe(0);
      expect(next.current.hint).toBeUndefined();
    }
    const fresh = await check(path);
    expect(fresh.id).not.toBe(start.current.id);
    await call('student', path + '/answer', choose(start.current, true)).expect(409);
    const helped = await explain(path, 'hint');
    expect(helped.coaching.check.helped).toBe(true);
    await call('student', path + '/check/answer', choose(fresh, true)).expect(200);
    const resumed = await resume(path);
    expect(resumed.current.id).toEqual(start.current.id);
    expect(resumed.supportHistory[0]).toMatchObject({ independent: 0, assisted: 1 });
    const next = (await call('student', path + '/answer', choose(resumed.current, true)).expect(200)).body;
    expect(next.current.id).not.toBe(fresh.id);
  });

  it('falls back on outage, rejects stale requests and escalates repeated failed checks to a teacher', async () => {
    const { path } = await publish('PRACTICE', 1);
    const p = await resume(path);
    await call('student', path + '/answer', choose(p.current, false)).expect(200);
    for (let i = 0; i < 2; i++) {
      generation.mockRejectedValueOnce(new BadGatewayException());
      const result = await explain(path);
      expect(result.coaching.message.fallback).toBe(true);
      expect(result.coaching.lessons[0].id).toBe(id(408));
      expect(result.answered).toBe(1);
      await call('student', path + '/explain', { revision: 0, action: 'hint', locale: 'ar' }).expect(409);
      const fresh = await check(path);
      await call('student', path + '/check/answer', choose(fresh, false)).expect(200);
    }
    const end = await resume(path);
    expect(end.supportHistory[0].needsTeacher).toBe(true);
    await call('student', path + '/explain', { revision: end.coaching.revision, action: 'start', locale: 'ar' }).expect(409);
  });

  it('rejects ungrounded answers, duplicate examples and untrusted client source or skill overrides', async () => {
    const { path } = await publish('PRACTICE', 1);
    const p = await resume(path);
    await call('student', path + '/explain', { action: 'hint', locale: 'en', revision: p.coaching.revision,
      skillId: id(504), lessonIds: [id(508)] }).expect(400);
    const generated = { answer: 'Divide twelve beads into three equal groups.', grounded: true,
      citations: [{ sourceId: id(408), title: '', quote: 'Fictional' }], usage: { inputTokens: 12, outputTokens: 5 } };
    generation.mockResolvedValueOnce(generated);
    expect((await explain(path, 'example')).coaching.message.text).toBe(generated.answer);
    generation.mockResolvedValueOnce(generated);
    expect((await explain(path, 'example')).coaching.message.fallback).toBe(true);
    generation.mockResolvedValueOnce({ ...generated, answer: 'Unapproved', citations: [{ sourceId: id(508), title: 'Other', quote: 'X' }] });
    const fallback = await explain(path, 'simpler');
    expect(JSON.stringify(fallback)).not.toContain('Unapproved');
    expect(fallback.coaching.message.fallback).toBe(true);
    expect(fallback.answered).toBe(0);
  });

  it('responds to later practice misses after an earlier independent check', async () => {
    const { path } = await publish('PRACTICE', 4);
    await resume(path);
    await explain(path, 'start');
    const fresh = await check(path);
    await call('student', path + '/check/answer', choose(fresh, true)).expect(200);
    let p = await resume(path);
    expect(p.coaching.recommended).toBe('guide');
    for (let i = 0; i < 3; i++) {
      p = (await call('student', path + '/answer', choose(p.current, false)).expect(200)).body;
    }
    expect(p.coaching.recommended).toBe('foundation');
    expect(p.supportHistory[0].independent).toBe(1);
  });

  it('does not offer a copied diagnostic prompt as a fresh check in another publication', async () => {
    const diagnostic = await publish('DIAGNOSTIC', 1);
    const original = (await resume(diagnostic.path)).current;
    await call('student', diagnostic.path + '/answer', choose(original, false)).expect(200);
    const items = [];
    for (const difficulty of [2, 1]) {
      const question = (await call('teacher', 'question-banks/' + id(701) + '/questions', {
        type: 'MULTIPLE_CHOICE', points: 1, text: difficulty === 2 ? 'Try an independent sum' : original.text,
        options: [{ text: 'First', isCorrect: true }, { text: 'Second', isCorrect: false }],
      }).expect(201)).body;
      items.push({ id: question.id, skillId: diagnostic.base, difficulty });
    }
    const pool = (await call('teacher', 'adaptive', { mode: 'PRACTICE', limit: 1, targetIds: [diagnostic.base],
      items, sectionSubjectId: id(405), bankId: id(701), unitId: id(407) }).expect(201)).body;
    const path = 'adaptive/' + pool.id;
    expect((await resume(path)).current.text).toBe('Try an independent sum');
    const taught = await explain(path);
    expect(taught.coaching.noFresh).toBe(true);
    await call('student', path + '/check', { revision: taught.coaching.revision }).expect(409);
  });

  it('suppresses cached help and rejects every assistance path during an open exam without calling AI', async () => {
    const { path } = await publish('PRACTICE', 2);
    const p = await explain(path);
    const count = generation.mock.calls.length;
    const exam = (await call('teacher', 'assessments', { sectionSubjectId: id(405), type: 'EXAM', title: 'No help' }).expect(201)).body;
    const url = 'assessments/' + exam.id;
    await call('teacher', url + '/questions', { questions: [{ questionId: id(711), order: 0 }] }, 'put').expect(200);
    await call('teacher', url + '/publish', {}).expect(200);
    expect((await resume(path)).coaching).toBeUndefined();
    await call('student', path + '/explain', { revision: p.coaching.revision, action: 'hint', locale: 'ar' }).expect(403);
    await call('student', path + '/help', { questionId: p.current.id }).expect(403);
    await call('student', path + '/check', { revision: p.coaching.revision }).expect(403);
    await call('student', 'ai/tutor/ask', { sectionSubjectId: id(405), question: 'Exam answer?' }).expect(403);
    expect(generation).toHaveBeenCalledTimes(count);
    await call('teacher', url + '/close', {}).expect(200);
    expect((await resume(path)).coaching.message).toEqual(p.coaching.message);
  });

  it('rechecks publication before reusing a stored explanation and keeps the answer when material disappears', async () => {
    const { path } = await publish('PRACTICE', 2);
    const start = await resume(path);
    await call('student', path + '/answer', choose(start.current, false)).expect(200);
    const before = await explain(path);
    expect(before.coaching.message.text).toBeTruthy();
    await call('teacher', 'lessons/' + id(408), { status: 'ARCHIVED' }, 'patch').expect(200);
    const after = await resume(path);
    expect(after.answered).toBe(1);
    expect(after.current.id).toBe(before.current.id);
    expect(after.coaching.message).toBeUndefined();
    expect(after.coaching.lessons).toEqual([]);
    await call('student', path + '/check', { revision: after.coaching.revision }).expect(409);
  });
});
