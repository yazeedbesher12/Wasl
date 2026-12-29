import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bearer, createMemoryApp, developmentId as id, login } from './memory-harness';

// Every learner and item in this suite is fictional; no provider calls are needed.
describe('Teacher-approved misconception detection', () => {
  let app: INestApplication;
  const tokens: Record<string, string> = {};
  const keys = new Map<string, { right: string; pattern: string; other: string }>();
  let index = 0;
  const call = (who: string, path: string, body?: object, method: 'post' | 'get' | 'patch' = body ? 'post' : 'get') =>
    request(app.getHttpServer())[method]('/api/v1/' + path).set('Authorization', tokens[who]).send(body);
  const resume = async (path: string) => (await call('student', path + '/start', {}).expect(200)).body;
  const pick = (q: {id: string}, kind: 'right' | 'pattern' | 'other') => ({ questionId: q.id, optionId: keys.get(q.id)![kind] });
  async function fixture(mode = 'PRACTICE', limit = 1, count = 4) {
    const n = ++index;
    const skill = (await call('teacher', 'skills', {subjectId: id(404), nameAr: 'جمع الكسور ' + n, nameEn: 'Adding fractions ' + n}).expect(201)).body.id;
    const items = [];
    for (let j = 0; j < count; j++) {
      const q = (await call('teacher', 'question-banks/' + id(701) + '/questions', {
        type: 'MULTIPLE_CHOICE', points: 1, text: `Fictional fraction ${n}/${j}: add the fractions`,
        options: [{text: 'Correct common denominator', isCorrect: true}, {text: 'Add numerator and denominator separately', isCorrect: false}, {text: 'Multiply instead', isCorrect: false}],
      }).expect(201)).body;
      const right = q.options.find((o: {isCorrect: boolean}) => o.isCorrect).id;
      const pattern = q.options.find((o: {text: string}) => o.text.startsWith('Add numerator')).id;
      const other = q.options.find((o: {text: string}) => o.text === 'Multiply instead').id;
      keys.set(q.id, {right, pattern, other});
      items.push({id: q.id, skillId: skill, difficulty: 2, hint: 'Use equal-sized parts', misconceptionTags: [
        {optionId: pattern, misconceptionId: 'add-both'}, {optionId: other, misconceptionId: 'multiply'},
      ]});
    }
    const body = {sectionSubjectId: id(405), unitId: id(407), bankId: id(701), targetIds: [skill], mode, limit, items,
      misconceptions: [
        {id: 'add-both', skillId: skill, nameAr: 'جمع البسط والمقام مباشرة', nameEn: 'Adding numerators and denominators directly', lessonIds: [id(408)]},
        {id: 'multiply', skillId: skill, nameAr: 'ضرب بدل الجمع', nameEn: 'Multiplying instead of adding', lessonIds: []},
      ]};
    const pool = (await call('teacher', 'adaptive', body).expect(201)).body;
    return {path: 'adaptive/' + pool.id, poolId: pool.id, body};
  }
  const hypothesis = (p: any) => p.misconceptions.findings.find((f: any) => f.id === 'add-both');
  async function suspected(path: string) {
    const start = await resume(path);
    return (await call('student', path + '/answer', pick(start.current, 'pattern')).expect(200)).body;
  }
  async function verify(path: string, p: any) {
    const f = hypothesis(p);
    const command = () => call('student', path + '/misconceptions/verify', {patternId: f.id, revision: f.revision}).expect(200);
    await Promise.all([command(), command()]);
    return resume(path);
  }
  async function teacherView(poolId: string) {
    const home = (await call('teacher', 'adaptive').expect(200)).body;
    return home.activities.find((a: any) => a.id === poolId).progress[0];
  }
  beforeAll(async () => {
    app = await createMemoryApp();
    await app.listen(0, '127.0.0.1');
    for (const [who, email] of Object.entries({student: 'student1', teacher: 'teacher1', parent: 'parent', foreign: 'student2', outsider: 'teacher2'}))
      tokens[who] = bearer((await login(app, email + '@wasl.test')).accessToken);
  });
  afterAll(async () => { await app?.close(); });

  it('requires a fresh independent check before targeted support, resumes, and preserves grades and diagnostic results', async () => {
    const {path, poolId} = await fixture('DIAGNOSTIC');
    const before = (await call('student', 'me/skills')).body;
    const p = await suspected(path);
    expect(hypothesis(p)).toMatchObject({status: 'suspected', matching: 1, canConfirm: true, lessons: []});
    expect(hypothesis(p).nameEn).toBeUndefined();
    const checked = await verify(path, p);
    const q = checked.coaching.check;
    expect(q.confirmation).toBe(true);
    await call('student', 'ai/tutor/ask', {sectionSubjectId: id(405), question: q.text}).expect(403);
    expect((await resume(path)).coaching.check).toEqual(q);
    expect(JSON.stringify(q)).not.toMatch(/isCorrect|key|misconceptionTags/);
    await call('student', path + '/explain', {revision: checked.coaching.revision, action: 'hint', locale: 'en'}).expect(409);
    const submit = () => call('student', path + '/check/answer', pick(q, 'pattern')).expect(200);
    await Promise.all([submit(), submit()]);
    await call('student', path + '/check/answer', pick(q, 'right')).expect(409);
    const after = await resume(path);
    expect(hypothesis(after)).toMatchObject({status: 'supported', matching: 2, independent: 2, canConfirm: false,
      nameEn: 'Adding numerators and denominators directly', lessons: [{id: id(408)}]});
    expect(after.coaching.recommended).toBe('foundation');
    expect(after.report).toEqual(p.report);
    expect((await call('student', 'me/skills')).body).toEqual(before);
    const teacher = await teacherView(poolId);
    expect(hypothesis(teacher).evidence).toHaveLength(2);
    expect(hypothesis(teacher).evidence[1].confirmation).toBe(true);
    const parent = (await call('parent', 'adaptive/children/' + id(112) + '?schoolId=' + id(1)).expect(200)).body;
    const child = parent.activities.find((a: any) => a.id === poolId).progress[0];
    expect(hypothesis(child).status).toBe('supported');
    expect(JSON.stringify(child.misconceptions)).not.toMatch(/questionId|selected|reviewTarget|revision|canConfirm/);
    await call('student', path + '/explain', {revision: after.coaching.revision, action: 'recommended', locale: 'en'}).expect(200);
    const taught = await resume(path);
    await call('student', path + '/check', {revision: taught.coaching.revision}).expect(200);
    const newCheck = (await resume(path)).coaching.check;
    await call('student', path + '/check/answer', pick(newCheck, 'right')).expect(200);
    const recovered = await resume(path);
    expect(hypothesis(recovered).status).toBe('supported');
    expect(recovered.coaching.recommended).toBe('guide');
  });

  it('treats a correct verification or another distractor as inconclusive, not a confirmed misconception', async () => {
    for (const answer of ['right', 'other'] as const) {
      const {path} = await fixture();
      const checked = await verify(path, await suspected(path));
      await call('student', path + '/check/answer', pick(checked.coaching.check, answer)).expect(200);
      const after = hypothesis(await resume(path));
      expect(after).toMatchObject({status: 'inconclusive', lessons: [], canConfirm: false});
      expect(after.nameEn).toBeUndefined();
    }
  });

  it('never treats an assisted mistake as independent confirmation evidence', async () => {
    const {path} = await fixture();
    const start = await resume(path);
    await call('student', path + '/help', {questionId: start.current.id}).expect(200);
    const after = (await call('student', path + '/answer', pick(start.current, 'pattern')).expect(200)).body;
    expect(hypothesis(after)).toMatchObject({status: 'inconclusive', independent: 0, canConfirm: false, lessons: []});
    await call('student', path + '/misconceptions/verify', {patternId: 'add-both', revision: hypothesis(after).revision}).expect(409);
  });

  it('suppresses findings and verification until a diagnostic is complete', async () => {
    const {path} = await fixture('DIAGNOSTIC', 2);
    const p = await suspected(path);
    expect(p.misconceptions).toBeUndefined();
    await call('student', path + '/misconceptions/verify', {patternId: 'add-both', revision: 0}).expect(403);
    await call('student', path + '/answer', pick(p.current, 'right')).expect(200);
  });

  it('does not reuse the current item, and reports exhaustion without inventing a check', async () => {
    const {path} = await fixture('PRACTICE', 4, 2);
    const p = await suspected(path);
    expect(hypothesis(p).noFresh).toBe(true);
    await call('student', path + '/misconceptions/verify', {patternId: 'add-both', revision: hypothesis(p).revision}).expect(409);
    await call('student', path + '/answer', pick(p.current, 'pattern')).expect(200);
    expect(hypothesis(await resume(path)).status).toBe('suspected');
  });

  it('keeps an append-only teacher review ledger with rejection and correction without rewriting answers', async () => {
    const {path, poolId} = await fixture();
    const start = await suspected(path);
    let p = await teacherView(poolId);
    const target = p.misconceptions.reviewTarget;
    const route = 'adaptive/' + target.sessionId + '/misconceptions/review';
    const command = {patternId: 'add-both', revision: target.revision, decision: 'REJECT', note: 'Private teacher observation'};
    await call('parent', route, command).expect(403);
    await call('student', route, command).expect(403);
    await call('outsider', route, command).expect(404);
    await call('teacher', route, {...command, note: ' '}).expect(400);
    await call('teacher', route, command).expect(200);
    await call('teacher', route, command).expect(409);
    expect(hypothesis(await resume(path))).toMatchObject({decision: 'REJECT', canConfirm: false, lessons: []});
    p = await teacherView(poolId);
    const correction = {...command, revision: p.misconceptions.reviewTarget.revision, decision: 'CORRECT', replacementId: 'multiply', note: 'The student explained multiplication in discussion'};
    await call('teacher', route, {...correction, replacementId: 'missing'}).expect(400);
    await call('teacher', route, correction).expect(200);
    const after = await resume(path);
    expect(hypothesis(after)).toMatchObject({decision: 'CORRECT', nameEn: 'Multiplying instead of adding'});
    expect(after.report).toEqual(start.report);
    expect(JSON.stringify(after)).not.toMatch(/Private teacher observation|The student explained/);
    const reviewed = hypothesis(await teacherView(poolId));
    expect(reviewed.evidence).toHaveLength(1);
    expect(reviewed.reviews.map((r: any) => r.decision)).toEqual(['REJECT', 'CORRECT']);
  });

  it('rejects stale verification and unauthorized enrollment or school access', async () => {
    const {path} = await fixture();
    const p = await suspected(path);
    await call('student', path + '/misconceptions/verify', {patternId: 'add-both', revision: hypothesis(p).revision + 1}).expect(409);
    await call('foreign', path + '/misconceptions/verify', {patternId: 'add-both', revision: hypothesis(p).revision}).expect(404);
    await call('parent', path + '/misconceptions/verify', {patternId: 'add-both', revision: hypothesis(p).revision}).expect(403);
  });

  it('pauses pattern support and verification during open official exams', async () => {
    const {path} = await fixture();
    const p = await suspected(path);
    const exam = (await call('teacher', 'assessments', {sectionSubjectId: id(405), type: 'EXAM', title: 'Independent exam'}).expect(201)).body;
    await request(app.getHttpServer()).put('/api/v1/assessments/' + exam.id + '/questions').set('Authorization', tokens.teacher).send({questions: [{questionId: id(711), order: 0}]}).expect(200);
    await call('teacher', 'assessments/' + exam.id + '/publish', {}).expect(200);
    expect((await resume(path)).misconceptions).toBeUndefined();
    await call('student', path + '/misconceptions/verify', {patternId: 'add-both', revision: hypothesis(p).revision}).expect(403);
    await call('teacher', 'assessments/' + exam.id + '/close', {}).expect(200);
  });

  it('validates wrong-option mappings, unique definitions, distinct prompts, and published class lessons', async () => {
    const {body} = await fixture();
    const invalid = structuredClone(body);
    invalid.items[0].misconceptionTags[0].optionId = keys.get(invalid.items[0].id)!.right;
    await call('teacher', 'adaptive', invalid).expect(400);
    await call('teacher', 'adaptive', {...body, misconceptions: [...body.misconceptions, body.misconceptions[0]]}).expect(400);
    await call('teacher', 'adaptive', {...body, items: [body.items[0]]}).expect(400);
    const foreignLesson = {...body, misconceptions: body.misconceptions.map(m => ({...m, lessonIds: [id(508)]}))};
    await call('teacher', 'adaptive', foreignLesson).expect(400);
  });
});
