import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bearer, createMemoryApp, developmentId as id, login } from './memory-harness';
import { localDay } from '../src/foundation/support.tables';

describe('Attendance school calendar (isolated memory)', () => {
  let app: INestApplication;
  beforeAll(async () => { app = await createMemoryApp(); });
  afterAll(async () => { await app?.close(); });
  afterEach(() => jest.useRealTimers());

  it.each([
    ['2026-12-19T21:30:00Z', '2026-12-19', '2026-12-20'],
    ['2026-12-19T22:30:00Z', '2026-12-20', '2026-12-21'],
    ['2026-07-19T21:30:00Z', '2026-07-20', '2026-07-21'],
  ])('uses the school date at %s, preserves records, and rejects tomorrow', async (instant, today, tomorrow) => {
    // Fake only the clock; leave HTTP and Nest's async scheduling running normally.
    jest.useFakeTimers({ now: new Date(instant), doNotFake: ['nextTick', 'queueMicrotask', 'hrtime', 'performance', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    expect(localDay(new Date())).toBe(today);
    const auth = bearer((await login(app, 'admin1@wasl.test')).accessToken);
    const input = { sectionSubjectId: id(405), date: today, entries: [{ studentId: id(112), status: 'PRESENT', note: 'Saved roster' }] };
    const save = (body: object) => request(app.getHttpServer()).put('/api/v1/attendance').set('Authorization', auth).send(body);
    const saved = await save(input);
    expect(saved.status).toBe(200);
    expect(saved.body.date).toBe(today);
    const record = saved.body.entries[0].record;
    expect(record).toMatchObject({ date: today, status: 'PRESENT' });
    const rejected = await save({ ...input, date: tomorrow });
    expect(rejected.status).toBe(400);
    expect(rejected.body.message).toBe('Attendance cannot be recorded for a future day');
    expect((await save(input)).body.entries[0].record).toEqual(record);
    expect((await save({ ...input, date: '2026-02-30' })).status).toBe(400);
    expect((await save({ ...input, entries: [...input.entries, ...input.entries] })).body.message).toBe('Each student can appear once');
    const invalidNote = await save({ ...input, entries: [{ ...input.entries[0], note: 'x'.repeat(501) }] });
    expect(invalidNote.status).toBe(400);
    expect(invalidNote.body.details).toEqual(expect.arrayContaining([expect.stringContaining('500')]));
  });
});
