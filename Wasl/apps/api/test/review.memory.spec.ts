import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ReviewService } from '../src/foundation/review.service';
import { reschedule } from '../src/foundation/review.engine';
import { bearer, createMemoryApp, developmentId as id, login } from './memory-harness';

describe('Spaced review', () => {
  let app: INestApplication;
  const tokens: Record<string, string> = {};
  const picks = new Map<string, string>();
  const call = (who: string, path: string, body?: object) => request(app.getHttpServer())[body ? 'post' : 'get']('/api/v1/' + path).set('Authorization', tokens[who]).send(body);
  const classId = id(405), path = 'review/' + classId;
  let clock: jest.SpyInstance;
  let diagnostic: string;
  beforeEach(async () => {
    app = await createMemoryApp(); await app.listen(0, '127.0.0.1');
    clock = jest.spyOn(app.get(ReviewService) as any, 'today').mockReturnValue('2026-12-29');
    for (const [who, email] of Object.entries({student: 'student1', teacher: 'teacher1', foreign: 'student2', parent: 'parent', outsider: 'teacher2'})) tokens[who] = bearer((await login(app, email + '@wasl.test')).accessToken);
  });
  afterEach(async () => {clock.mockRestore(); await app.close();});
  async function setup(learn = true, count = 7) {
    const skill = (await call('teacher', 'skills', {subjectId: id(404), nameAr: 'مهارة متعلّمة', nameEn: 'Learned skill'}).expect(201)).body.id;
    const items = [];
    for (let j = 0; j < count; j++) {
      const q = (await call('teacher', 'question-banks/' + id(701) + '/questions', {type: 'MULTIPLE_CHOICE', text: 'Independent review item ' + j, points: 1,
        options: [{text: 'Right', isCorrect: true}, {text: 'Wrong', isCorrect: false}]}).expect(201)).body;
      picks.set(q.id, q.options.find((o: any) => o.isCorrect).id);
      items.push({id: q.id, skillId: skill, difficulty: 2, hint: 'Recall equal-sized groups'});
    }
    const dto = {sectionSubjectId: classId, unitId: id(407), bankId: id(701), targetIds: [skill], limit: 3};
    diagnostic = 'adaptive/' + (await call('teacher', 'adaptive', {...dto, mode: 'DIAGNOSTIC', items: items.slice(0, 3)}).expect(201)).body.id;
    if (learn) {
      let p = (await call('student', diagnostic + '/start', {}).expect(200)).body;
      for (let i = 0; i < 3; i++) p = (await call('student', diagnostic + '/answer', {questionId: p.current.id, optionId: picks.get(p.current.id)}).expect(200)).body;
    }
    await call('teacher', 'adaptive', {...dto, mode: 'PRACTICE', items}).expect(201);
    return skill;
  }
  async function answer(p: any, right = true) {
    return (await call('student', path + '/answer', {questionId: p.current.id, day: p.day,
      optionId: right ? picks.get(p.current.id) : p.current.options.find((o: any) => o.id !== picks.get(p.current.id)).id}).expect(200)).body;
  }
  it('spaces independent success, resumes, handles duplicate answers and keeps diagnostic/official evidence unchanged', async () => {
    await setup();
    const before = (await call('student', 'me/skills')).body;
    const report = (await call('student', diagnostic + '/start', {}).expect(200)).body.report;
    const p = (await call('student', path + '/start', {}).expect(200)).body;
    expect(p.total).toBe(1); expect(p.current.text).not.toMatch(/item [012]$/);
    expect(JSON.stringify(p)).not.toMatch(/isCorrect|misconceptionTags|key/);
    expect((await call('student', path + '/start', {}).expect(200)).body.current).toEqual(p.current);
    await call('student', diagnostic + '/start', {}).expect(409);
    await call('student', 'ai/tutor/ask', {sectionSubjectId: classId, question: p.current.text}).expect(403);
    const [one, duplicate] = await Promise.all([answer(p), answer(p)]); expect(one).toEqual(duplicate);
    expect(one.skills[0]).toMatchObject({interval: 1, streak: 1, due: '2026-12-30'});
    await call('student', path + '/answer', {questionId: p.current.id, day: p.day, optionId: p.current.options.find((o: any) => o.id !== picks.get(p.current.id)).id}).expect(409);
    expect((await call('student', path + '/start', {}).expect(200)).body).toEqual(one);
    clock.mockReturnValue('2026-12-30');
    const next = (await call('student', path + '/start', {}).expect(200)).body;
    expect(next.current.id).not.toBe(p.current.id);
    const two = await answer(next); expect(two.skills[0]).toMatchObject({interval: 3, due: '2027-01-02', streak: 2});
    expect((await call('student', diagnostic + '/start', {}).expect(200)).body.report).toEqual(report);
    expect((await call('student', 'me/skills')).body).toEqual(before);
  });
  it('shortens review after an assisted answer or mistake and preserves an unfinished session across midnight', async () => {
    await setup(); const p = (await call('student', path + '/start', {}).expect(200)).body;
    const helped = (await call('student', path + '/help', {questionId: p.current.id, day: p.day}).expect(200)).body;
    expect(helped.current.hint).toBeTruthy(); clock.mockReturnValue('2026-12-30');
    expect((await call('student', path + '/start', {}).expect(200)).body.day).toBe('2026-12-29');
    const one = await answer(p); expect(one.skills[0]).toMatchObject({streak: 0, interval: 1, due: '2026-12-31'});
    clock.mockReturnValue('2026-12-31'); const next = (await call('student', path + '/start', {}).expect(200)).body;
    expect((await answer(next, false)).skills[0]).toMatchObject({streak: 0, interval: 1, due: '2027-01-01'});
  });
  it('does not seed unlearned skills, cannot fabricate questions when fresh items run out', async () => {
    await setup(false, 3);
    expect((await call('student', path + '/start', {}).expect(200)).body.total).toBe(0);
    let p = (await call('student', diagnostic + '/start', {}).expect(200)).body;
    expect((await call('student', 'review').expect(200)).body.paused).toBe(true);
    await call('student', path + '/start', {}).expect(409);
    for (let i = 0; i < 3; i++) p = (await call('student', diagnostic + '/answer', {questionId: p.current.id, optionId: picks.get(p.current.id)}).expect(200)).body;
    const empty = (await call('student', path + '/start', {}).expect(200)).body;
    expect(empty.skills[0]).toMatchObject({interval: 0, available: false}); expect(empty.current).toBeUndefined();
  });
  it('isolates learners and provides teacher/parent summaries without questions or keys', async () => {
    await setup(); await call('student', path + '/start', {}).expect(200);
    await call('foreign', path + '/start', {}).expect(404); await call('parent', path + '/start', {}).expect(403);
    const teacher = (await call('teacher', 'review').expect(200)).body;
    expect(teacher.classes[0].students[0].skills.length).toBe(1);
    expect(JSON.stringify(teacher)).not.toMatch(/Independent review item|options|current|hint|last/);
    expect((await call('outsider', 'review').expect(200)).body.classes.some((c: any) => c.id === classId)).toBe(false);
    const parent = (await call('parent', 'review/children/' + id(112) + '?schoolId=' + id(1)).expect(200)).body;
    expect(JSON.stringify(parent)).not.toMatch(/Independent review item|options|current|hint|last/);
    await call('parent', 'review/children/' + id(122) + '?schoolId=' + id(1)).expect(404);
  });
  it('uses a deterministic bounded schedule across month, year and leap-day boundaries', () => {
    let s = {due: '2026-12-31', interval: 0, streak: 0};
    for (const expected of [1,3,7,14,30,60,60]) {s = reschedule(s, s.due, true, false); expect(s.interval).toBe(expected);}
    expect(reschedule(s, '2028-02-28', false, false)).toEqual({due:'2028-02-29', interval:1, streak:0});
    expect(reschedule(s, '2026-12-31', true, true)).toEqual({due:'2027-01-01', interval:1, streak:0});
  });
});
