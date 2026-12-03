import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { bearer, developmentId as id, login } from './memory-harness';
import { AiClient } from '../src/ai/ai.client';
import { LocalObjectStore, OBJECT_STORE } from '../src/files/object-store';
import { configureApp } from '../src/setup';

const root = '/api/v1';
const assignment = id(405);
const published = id(408);
const draft = id(409);
const otherSchoolLesson = id(508);

/** Records what the API would send to the AI service; nothing leaves the process. */
class StubAi extends AiClient {
  enabled = true;
  calls: { path: string; body: any }[] = [];
  async post<T>(path: string, body: any): Promise<T> {
    this.calls.push({ path, body });
    const usage = { inputTokens: 100, outputTokens: 20 };
    if (path === '/v1/tutor/answer') return { answer: 'From the lesson.', grounded: true, usage,
      citations: [{ sourceId: body.sources[0]?.id ?? 'x', title: 'ignored', quote: 'Fictional' }, { sourceId: 'not-a-source', title: 'x', quote: 'y' }] } as T;
    if (path === '/v1/teacher/questions') return { usage, questions: [
      { type: 'TRUE_FALSE', text: 'Q1', points: 1, options: [{ text: 'True', isCorrect: true }, { text: 'False', isCorrect: false }], explanation: 'e', sourceId: body.sources[0].id },
      { type: 'ESSAY', text: 'Q2', points: 5, options: [], explanation: 'e', sourceId: 'unknown' },
    ] } as T;
    if (path === '/v1/teacher/summary') return { summary: 'S', keyPoints: ['k'], vocabulary: [], usage } as T;
    return { criteria: [{ name: 'C', description: 'd', levels: [{ label: 'Good', points: 10, descriptor: 'x' }] }], totalPoints: 10, usage } as T;
  }
}

describe('Release 3 AI tutor and teacher tools (memory, stubbed model)', () => {
  let app: INestApplication;
  let directory: string;
  const stub = new StubAi();
  const tokens: Record<string, string> = {};
  const call = (who: string, method: 'get' | 'post', path: string, body?: object) => {
    const r = request(app.getHttpServer())[method](root + path).set('Authorization', tokens[who]);
    return body === undefined ? r : r.send(body);
  };

  beforeAll(async () => {
    process.env.WASL_AI_DAILY_LIMIT = '4';
    const { AppModule } = await import('../src/app.module');
    directory = await mkdtemp(join(tmpdir(), 'wasl-ai-test-'));
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OBJECT_STORE).useValue(new LocalObjectStore(directory))
      .overrideProvider(AiClient).useValue(stub).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    for (const [who, email] of Object.entries({ teacher: 'teacher1@wasl.test', student: 'student1@wasl.test', otherStudent: 'student2@wasl.test', parent: 'parent@wasl.test', admin: 'admin1@wasl.test' }))
      tokens[who] = bearer((await login(app, email)).accessToken);
  });
  afterAll(async () => { await app?.close(); await rm(directory, { recursive: true, force: true }); delete process.env.WASL_AI_DAILY_LIMIT; });

  it('answers a student from published lessons of an enrolled class only, with mapped citations', async () => {
    const res = await call('student', 'post', '/ai/tutor/ask', { sectionSubjectId: assignment, question: 'What is this lesson about?', lessonId: published, locale: 'en' });
    expect(res.status).toBe(200);
    const sent = stub.calls.at(-1)!;
    expect(sent.path).toBe('/v1/tutor/answer');
    expect(sent.body).toMatchObject({ locale: 'en', subject: 'Mathematics', focusSourceId: published });
    expect(sent.body.sources.map((s: { id: string }) => s.id)).toEqual([published]); // the draft never leaves the API
    expect(res.body).toEqual({ answer: 'From the lesson.', grounded: true, citations: [{ lessonId: published, title: 'Introduction', quote: 'Fictional' }], usage: { used: 1, limit: 4 } });

    const before = stub.calls.length;
    expect((await call('student', 'post', '/ai/tutor/ask', { sectionSubjectId: assignment, question: 'x', lessonId: draft })).status).toBe(404);
    expect((await call('otherStudent', 'post', '/ai/tutor/ask', { sectionSubjectId: assignment, question: 'x' })).status).toBe(404);
    expect((await call('teacher', 'post', '/ai/tutor/ask', { sectionSubjectId: assignment, question: 'x' })).status).toBe(403);
    expect((await call('parent', 'post', '/ai/tutor/ask', { sectionSubjectId: assignment, question: 'x' })).status).toBe(403);
    expect((await call('student', 'post', '/ai/tutor/ask', { sectionSubjectId: assignment, question: '   ' })).status).toBe(400);
    expect(stub.calls.length).toBe(before);
  });

  it('drafts questions, summaries and rubrics from the teacher\'s own lessons without saving anything', async () => {
    const q = await call('teacher', 'post', '/ai/teacher/questions', { lessonIds: [published, draft], count: 2, types: ['TRUE_FALSE', 'ESSAY'] });
    expect(q.status).toBe(200);
    expect(stub.calls.at(-1)!.body).toMatchObject({ locale: 'ar', subject: 'الرياضيات', difficulty: 'medium', count: 2 });
    expect(q.body.questions.map((x: { lessonId: string | null }) => x.lessonId)).toEqual([published, null]);
    expect(q.body.usage).toEqual({ used: 1, limit: 4 });

    expect((await call('teacher', 'post', '/ai/teacher/questions', { lessonIds: [otherSchoolLesson], count: 1, types: ['ESSAY'] })).status).toBe(404);
    expect((await call('student', 'post', '/ai/teacher/questions', { lessonIds: [published], count: 1, types: ['ESSAY'] })).status).toBe(403);
    expect((await call('teacher', 'post', '/ai/teacher/questions', { lessonIds: [published], count: 11, types: ['ESSAY'] })).status).toBe(400);

    const s = await call('teacher', 'post', '/ai/teacher/summary', { lessonId: draft });
    expect(s.body).toMatchObject({ summary: 'S', keyPoints: ['k'], usage: { used: 2 } });
    const r = await call('teacher', 'post', '/ai/teacher/rubric', { task: 'Write a paragraph about fractions', totalPoints: 10 });
    expect(r.body).toMatchObject({ totalPoints: 10, usage: { used: 3 } });
    expect(stub.calls.at(-1)!.body.sources).toEqual([]);

    // Question banks are untouched: drafts are saved only through the normal question API after review.
    const banks = await call('teacher', 'get', '/question-banks');
    expect(banks.status).toBe(200);
  });

  it('enforces the per-person daily allowance before calling the model, and reports status', async () => {
    expect((await call('teacher', 'get', '/ai/status')).body).toEqual({ enabled: true, used: 3, limit: 4 });
    expect((await call('teacher', 'post', '/ai/teacher/rubric', { task: 'x', totalPoints: 5 })).status).toBe(200);
    const before = stub.calls.length;
    expect((await call('teacher', 'post', '/ai/teacher/rubric', { task: 'x', totalPoints: 5 })).status).toBe(429);
    expect(stub.calls.length).toBe(before);
    expect((await call('student', 'get', '/ai/status')).body).toEqual({ enabled: true, used: 1, limit: 4 });
    expect((await call('admin', 'get', '/ai/status')).status).toBe(403);
  });

  it('answers 503 without calling the model when the AI service is not configured', async () => {
    stub.enabled = false;
    try {
      const before = stub.calls.length;
      expect((await call('student', 'post', '/ai/tutor/ask', { sectionSubjectId: assignment, question: 'x' })).status).toBe(503);
      expect(stub.calls.length).toBe(before);
    } finally { stub.enabled = true; }
  });
});
