import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { bearer, createMemoryApp, developmentId as id, login, TEST_PASSWORD } from './memory-harness';
import { parseCsv } from '../src/foundation/import.service';
import { isoWeek } from '../src/foundation/alerts.service';

const root = '/api/v1';
type Actor = 'admin' | 'teacher' | 'student' | 'parent' | 'otherTeacher' | 'otherStudent' | 'otherAdmin';
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const assignment = id(405);
const student = id(112);

describe('Release 1 completion and Release 2 learning support (memory)', () => {
  let app: INestApplication;
  const tokens = {} as Record<Actor, string>;
  const call = (who: Actor, method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string, body?: object) => {
    const r = request(app.getHttpServer())[method](root + path).set('Authorization', tokens[who]);
    return body === undefined ? r : r.send(body);
  };

  beforeAll(async () => {
    app = await createMemoryApp();
    await app.listen(0, '127.0.0.1');
    for (const [who, email] of Object.entries({ admin: 'admin1@wasl.test', teacher: 'teacher1@wasl.test', student: 'student1@wasl.test', parent: 'parent@wasl.test', otherTeacher: 'teacher2@wasl.test', otherStudent: 'student2@wasl.test', otherAdmin: 'admin2@wasl.test' }))
      tokens[who as Actor] = bearer((await login(app, email)).accessToken);
  });
  afterAll(async () => { await app?.close(); });

  it('manages a weekly timetable with clash checks and role-scoped reads', async () => {
    const slot = await call('admin', 'post', '/timetable', { sectionSubjectId: assignment, weekday: 0, startsAt: '08:00', endsAt: '08:45', room: 'A1' });
    expect(slot.status).toBe(201);
    expect((await call('admin', 'post', '/timetable', { sectionSubjectId: assignment, weekday: 0, startsAt: '08:30', endsAt: '09:00' })).status).toBe(409);
    expect((await call('admin', 'post', '/timetable', { sectionSubjectId: assignment, weekday: 0, startsAt: '09:00', endsAt: '08:00' })).status).toBe(400);
    expect((await call('teacher', 'post', '/timetable', { sectionSubjectId: assignment, weekday: 1, startsAt: '08:00', endsAt: '08:45' })).status).toBe(403);
    expect((await call('otherAdmin', 'post', '/timetable', { sectionSubjectId: assignment, weekday: 1, startsAt: '08:00', endsAt: '08:45' })).status).toBe(404);
    const mine = await call('student', 'get', '/timetable');
    expect(mine.body).toEqual([expect.objectContaining({ slot: expect.objectContaining({ id: slot.body.id, room: 'A1' }), class: expect.objectContaining({ subjectNameEn: 'Mathematics', sectionName: 'أ' }) })]);
    expect((await call('teacher', 'get', '/timetable')).body).toHaveLength(1);
    expect((await call('otherStudent', 'get', '/timetable')).body).toHaveLength(0);
    expect((await call('parent', 'get', `/parent/children/${student}/timetable`)).body).toHaveLength(1);
    expect((await call('admin', 'patch', `/timetable/${slot.body.id}`, { room: null, startsAt: '10:00', endsAt: '10:45' })).body).toMatchObject({ room: null, startsAt: '10:00' });
    const removed = await call('admin', 'post', '/timetable', { sectionSubjectId: assignment, weekday: 3, startsAt: '08:00', endsAt: '08:45' });
    expect((await call('admin', 'delete', `/timetable/${removed.body.id}`)).status).toBe(204);
    expect((await call('student', 'get', '/timetable')).body).toHaveLength(1);
  });

  it('runs class discussions for the teacher and enrolled students only', async () => {
    const thread = await call('student', 'post', '/discussions', { sectionSubjectId: assignment, title: 'Fractions question', body: 'How do I simplify 4/8?' });
    expect(thread.status).toBe(201);
    expect((await call('otherStudent', 'get', `/discussions/${thread.body.id}`)).status).toBe(404);
    expect((await call('parent', 'get', '/discussions')).status).toBe(403);
    expect((await call('admin', 'post', `/discussions/${thread.body.id}/posts`, { body: 'Admin note' })).status).toBe(403);
    const reply = await call('teacher', 'post', `/discussions/${thread.body.id}/posts`, { body: 'Divide both by 4.' });
    expect(reply.body).toMatchObject({ authorRole: 'TEACHER', author: { id: id(111) } });
    const detail = await call('student', 'get', `/discussions/${thread.body.id}`);
    expect(detail.body.discussion).toMatchObject({ postCount: 1, locked: false });
    expect((await call('student', 'post', `/discussions/${thread.body.id}/lock`, { locked: true })).status).toBe(403);
    expect((await call('teacher', 'post', `/discussions/${thread.body.id}/lock`, { locked: true })).body.locked).toBe(true);
    expect((await call('student', 'post', `/discussions/${thread.body.id}/posts`, { body: 'Thanks' })).status).toBe(409);
    expect((await call('student', 'get', '/discussions')).body.total).toBe(1);
  });

  it('registers push devices idempotently per member', async () => {
    const token = 'ExponentPushToken[' + randomUUID().replace(/-/g, '') + ']';
    const first = await call('parent', 'post', '/devices', { token, platform: 'ANDROID' });
    const again = await call('parent', 'post', '/devices', { token, platform: 'IOS' });
    expect(first.status).toBe(200);
    expect(again.body).toMatchObject({ id: first.body.id, platform: 'IOS' });
    expect((await call('parent', 'post', '/devices/unregister', { token })).body).toEqual({ count: 1 });
    expect((await call('parent', 'post', '/devices/unregister', { token })).body).toEqual({ count: 0 });
  });

  it('imports people from CSV all-or-nothing, with a dry run', async () => {
    expect(parseCsv('a,b\n"x, y","say ""hi"""\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
    const email = `${randomUUID()}@wasl.test`;
    const good = `email,fullName,role,password\n${email},سارة أحمد,طالب,${TEST_PASSWORD}\nteacher1@wasl.test,,student,\n`;
    const bad = good + 'not-an-email,X,student,' + TEST_PASSWORD + '\n';
    const rejected = await call('admin', 'post', '/users/import', { csv: bad });
    expect(rejected.body).toMatchObject({ applied: false, errors: 1, created: 1, memberships: 1 });
    expect(rejected.body.rows[2]).toMatchObject({ line: 4, outcome: 'error' });
    expect((await call('admin', 'post', '/users/import', { csv: good, dryRun: true })).body).toMatchObject({ applied: false, errors: 0 });
    await expect(login(app, email)).rejects.toThrow();
    const applied = await call('admin', 'post', '/users/import', { csv: good });
    expect(applied.body).toMatchObject({ applied: true, created: 1, memberships: 1, errors: 0 });
    expect((await login(app, email)).user.activeRole).toBe('STUDENT');
    expect((await call('admin', 'post', '/users/import', { csv: good })).body).toMatchObject({ applied: true, created: 0, memberships: 0, skipped: 2 });
    expect((await call('teacher', 'post', '/users/import', { csv: good })).status).toBe(403);
  });

  it('records attendance and lesson progress within relationship scope', async () => {
    const today = day(0);
    expect((await call('teacher', 'put', '/attendance', { sectionSubjectId: assignment, date: day(2), entries: [{ studentId: student, status: 'PRESENT' }] })).status).toBe(400);
    expect((await call('otherTeacher', 'put', '/attendance', { sectionSubjectId: assignment, date: today, entries: [{ studentId: student, status: 'PRESENT' }] })).status).toBe(404);
    expect((await call('teacher', 'put', '/attendance', { sectionSubjectId: assignment, date: today, entries: [{ studentId: id(122), status: 'PRESENT' }] })).status).toBe(404);
    const sheet = await call('teacher', 'put', '/attendance', { sectionSubjectId: assignment, date: today, entries: [{ studentId: student, status: 'LATE', note: 'Bus delay' }] });
    expect(sheet.body.entries).toEqual(expect.arrayContaining([expect.objectContaining({ student: expect.objectContaining({ id: student }), record: expect.objectContaining({ status: 'LATE', note: 'Bus delay' }) })]));
    const mine = await call('student', 'get', '/me/attendance');
    expect(mine.body).toMatchObject({ counts: { LATE: 1 }, rate: 100 });
    expect((await call('parent', 'get', `/parent/children/${student}/attendance`)).body.counts.LATE).toBe(1);
    expect((await call('otherStudent', 'get', '/me/attendance')).body.records).toHaveLength(0);

    expect((await call('student', 'put', `/lessons/${id(409)}/progress`, { progress: 50 })).status).toBe(404);
    expect((await call('otherStudent', 'put', `/lessons/${id(408)}/progress`, { progress: 50 })).status).toBe(404);
    expect((await call('student', 'put', `/lessons/${id(408)}/progress`, { progress: 40 })).body).toMatchObject({ progress: 40, completedAt: null });
    expect((await call('student', 'put', `/lessons/${id(408)}/progress`, { progress: 100 })).body.completedAt).not.toBeNull();
    expect((await call('student', 'put', `/lessons/${id(408)}/progress`, { progress: 10 })).body.progress).toBe(100);
    const progress = await call('teacher', 'get', `/teacher/classes/${assignment}/progress`);
    expect(progress.body.students[0]).toMatchObject({ completed: 1, progress: { [id(408)]: 100 } });
  });

  it('turns released marks into skill evidence, skill maps and learning paths', async () => {
    const base = await call('teacher', 'post', '/skills', { subjectId: id(404), nameAr: 'الجمع', nameEn: 'Addition', code: 'M1' });
    const next = await call('teacher', 'post', '/skills', { subjectId: id(404), nameAr: 'الضرب', nameEn: 'Multiplication', code: 'M2', prerequisiteIds: [base.body.id] });
    expect(next.body.prerequisiteIds).toEqual([base.body.id]);
    expect((await call('teacher', 'patch', `/skills/${base.body.id}`, { prerequisiteIds: [next.body.id] })).status).toBe(409);
    expect((await call('otherTeacher', 'post', '/skills', { subjectId: id(404), nameAr: 'x', nameEn: 'x' })).status).toBe(404);
    expect((await call('student', 'post', '/skills', { subjectId: id(404), nameAr: 'x', nameEn: 'x' })).status).toBe(403);

    const questions: { id: string; option: string; points: number }[] = [];
    for (const points of [4, 6]) {
      const q = await call('teacher', 'post', `/question-banks/${id(701)}/questions`, { type: 'MULTIPLE_CHOICE', text: `Skill question ${points}`, points, options: [{ text: 'Right', isCorrect: true }, { text: 'Wrong', isCorrect: false }] });
      questions.push({ id: q.body.id, option: q.body.options[0].id, points });
    }
    expect((await call('teacher', 'put', `/questions/${questions[0].id}/skills`, { skillIds: [base.body.id] })).body.skillIds).toEqual([base.body.id]);
    expect((await call('teacher', 'put', `/questions/${questions[1].id}/skills`, { skillIds: [next.body.id] })).status).toBe(200);
    expect((await call('teacher', 'get', `/questions/${questions[0].id}/skills`)).body.skillIds).toEqual([base.body.id]);

    const created = await call('teacher', 'post', '/assessments', { sectionSubjectId: assignment, type: 'ASSIGNMENT', title: 'Skill check' });
    const assessmentId = created.body.id as string;
    await call('teacher', 'put', `/assessments/${assessmentId}/questions`, { questions: questions.map((q, order) => ({ questionId: q.id, order })) });
    expect((await call('teacher', 'post', `/assessments/${assessmentId}/publish`)).status).toBe(200);
    const submission = await call('student', 'post', `/assessments/${assessmentId}/submit`, { answers: questions.map(q => ({ questionId: q.id, optionId: q.option })) });
    await call('teacher', 'post', `/assessments/${assessmentId}/close`);
    expect((await call('teacher', 'post', `/submissions/${submission.body.id}/grade`, { answers: [{ questionId: questions[0].id, score: 4 }, { questionId: questions[1].id, score: 1.5 }] })).status).toBe(200);
    expect((await call('student', 'get', '/me/skills')).body.subjects).toEqual([expect.objectContaining({ skills: expect.arrayContaining([expect.objectContaining({ level: 'unassessed' })]) })]);
    expect((await call('teacher', 'post', `/assessments/${assessmentId}/release`)).status).toBe(200);

    const map = await call('student', 'get', '/me/skills');
    const scores = Object.fromEntries(map.body.subjects[0].skills.map((s: { skill: { id: string }; score: number; level: string }) => [s.skill.id, s]));
    expect(scores[base.body.id]).toMatchObject({ score: 100, level: 'mastered', evidence: 1 });
    expect(scores[next.body.id]).toMatchObject({ score: 25, level: 'weak' });
    expect((await call('parent', 'get', `/parent/children/${student}/skills`)).body.subjects[0].skills).toHaveLength(2);
    expect((await call('teacher', 'get', `/teacher/classes/${assignment}/skills`)).body.students.find((s: { student: { id: string } }) => s.student.id === student).scores[next.body.id]).toBe(25);

    expect((await call('teacher', 'post', '/path-rules', { sectionSubjectId: assignment, skillId: next.body.id, threshold: 50 })).status).toBe(400);
    const rule = await call('teacher', 'post', '/path-rules', { sectionSubjectId: assignment, skillId: next.body.id, threshold: 50, lessonId: id(408), note: 'Review times tables' });
    expect(rule.status).toBe(201);
    await call('teacher', 'post', '/path-rules', { sectionSubjectId: assignment, skillId: base.body.id, threshold: 50, note: 'Never shown: mastered' });
    const path = await call('student', 'get', '/me/learning-path');
    expect(path.body.items).toEqual([expect.objectContaining({ ruleId: rule.body.id, score: 25, lesson: expect.objectContaining({ id: id(408), done: true }), done: true })]);
    expect((await call('parent', 'get', `/parent/children/${student}/learning-path`)).body.items).toHaveLength(1);
    await call('teacher', 'patch', `/path-rules/${rule.body.id}`, { active: false });
    expect((await call('student', 'get', '/me/learning-path')).body.items).toHaveLength(0);
  });

  it('builds a catch-up plan from missed work and spreads it over study days', async () => {
    const input = { sectionSubjectId: assignment, studentId: student, missedFrom: '2026-08-31', missedTo: '2026-09-02', deadline: day(15), studyDays: [0, 1, 2, 3, 4] };
    expect((await call('otherTeacher', 'post', '/catch-up-plans/preview', input)).status).toBe(404);
    expect((await call('teacher', 'post', '/catch-up-plans/preview', { ...input, deadline: day(-1) })).status).toBe(400);
    const preview = await call('teacher', 'post', '/catch-up-plans/preview', input);
    // The published lesson is already finished; the open practice task was never submitted.
    expect(preview.body.items).toEqual([expect.objectContaining({ kind: 'ASSESSMENT', assessmentId: id(801), position: 0 })]);
    expect(preview.body.items[0].dueOn > day(0)).toBe(true);
    const plan = await call('teacher', 'post', '/catch-up-plans', { ...input, note: 'Two days off' });
    expect(plan.status).toBe(201);
    expect((await call('teacher', 'post', '/catch-up-plans', input)).status).toBe(409);
    const mine = await call('student', 'get', '/me/catch-up-plans');
    expect(mine.body).toHaveLength(1);
    const item = mine.body[0].items[0];
    expect((await call('otherStudent', 'patch', `/catch-up-plans/${plan.body.id}/items/${item.id}`, { done: true })).status).toBe(404);
    expect((await call('student', 'patch', `/catch-up-plans/${plan.body.id}/items/${item.id}`, { done: true })).body.items[0].doneAt).not.toBeNull();
    expect((await call('parent', 'get', `/parent/children/${student}/catch-up-plans`)).body[0].items[0].doneAt).not.toBeNull();
    expect((await call('teacher', 'patch', `/catch-up-plans/${plan.body.id}`, { status: 'COMPLETED' })).body.status).toBe('COMPLETED');
    expect((await call('student', 'patch', `/catch-up-plans/${plan.body.id}/items/${item.id}`, { done: false })).status).toBe(409);
  });

  it('raises early-support alerts once and links interventions', async () => {
    for (const offset of [-1, -2, -3]) await call('teacher', 'put', '/attendance', { sectionSubjectId: assignment, date: day(offset), entries: [{ studentId: student, status: 'ABSENT' }] });
    const scan = await call('teacher', 'post', '/support-alerts/scan', { sectionSubjectId: assignment });
    const absence = scan.body.alerts.find((a: { kind: string }) => a.kind === 'REPEATED_ABSENCE');
    expect(absence).toMatchObject({ metric: 3, periodKey: isoWeek(day(0)), status: 'OPEN', student: { id: student } });
    expect((await call('teacher', 'post', '/support-alerts/scan', {})).body.created).toBe(0);
    expect((await call('otherTeacher', 'get', '/support-alerts')).body).toHaveLength(0);
    expect((await call('student', 'get', '/support-alerts')).status).toBe(403);
    expect((await call('admin', 'get', '/support-alerts', undefined)).body.length).toBeGreaterThan(0);
    const plan = await call('teacher', 'post', '/interventions', { sectionSubjectId: assignment, studentId: student, alertId: absence.id, goal: 'Attend every lesson next week', actions: 'Call the parent; check in daily', followUpOn: day(7) });
    expect(plan.body).toMatchObject({ status: 'PLANNED', teacher: { id: id(111) } });
    expect((await call('teacher', 'get', `/support-alerts?status=ACKNOWLEDGED`)).body.map((a: { id: string }) => a.id)).toContain(absence.id);
    expect((await call('admin', 'patch', `/interventions/${plan.body.id}`, { status: 'COMPLETED' })).body.status).toBe('COMPLETED');
    expect((await call('teacher', 'patch', `/support-alerts/${absence.id}`, { status: 'RESOLVED' })).body.resolvedAt).not.toBeNull();
  });

  it('warns about crowded deadlines with counts only', async () => {
    const check = await call('teacher', 'get', `/schedule-check?sectionSubjectId=${assignment}&date=${day(3)}`);
    expect(check.body).toMatchObject({ date: day(3), warning: false });
    expect((await call('otherTeacher', 'get', `/schedule-check?sectionSubjectId=${assignment}&date=${day(3)}`)).status).toBe(404);
  });

  it('keeps every new resource inside its school', async () => {
    for (const path of ['/timetable', '/discussions', '/skills', '/path-rules', '/catch-up-plans', '/support-alerts', '/interventions']) {
      const res = await call('otherAdmin', 'get', path);
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain(id(1));
    }
  });
});
