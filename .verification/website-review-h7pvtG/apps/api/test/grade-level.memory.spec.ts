import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bearer, createMemoryApp, login } from './memory-harness';

describe('School grade levels (isolated memory)', () => {
  let app: INestApplication;
  let auth: string;
  beforeAll(async () => {
    app = await createMemoryApp();
    auth = bearer((await login(app, 'admin1@wasl.test')).accessToken);
  });
  afterAll(async () => { await app?.close(); });
  const create = (body: object) => request(app.getHttpServer()).post('/api/v1/grades').set('Authorization', auth).send(body);
  const edit = (id: string, body: object) => request(app.getHttpServer()).patch('/api/v1/grades/' + id).set('Authorization', auth).send(body);
  const get = (id: string) => request(app.getHttpServer()).get('/api/v1/grades/' + id).set('Authorization', auth);

  it('allows level 0, rejects negative creates/edits, and preserves the saved grade', async () => {
    const created = await create({ name: 'Synthetic grade', level: 0 });
    expect(created.status).toBe(201);
    const changed = await edit(created.body.id, { level: -1 });
    expect(changed.status).toBe(400);
    expect(changed.body.details).toContain('Grade level must be a whole number from 0 to 2147483647');
    expect((await create({ name: 'Negative grade', level: -1 })).status).toBe(400);
    expect((await get(created.body.id)).body).toEqual(created.body);
    expect((await edit(created.body.id, { level: 1 })).status).toBe(200);
    expect((await edit(created.body.id, { level: 0 })).body).toMatchObject({ level: 0 });
    expect((await create({ name: 'Duplicate zero', level: 0 })).status).toBe(409);
    const largest = await create({ name: 'Largest level', level: 2147483647 });
    expect(largest.status).toBe(201);
    expect((await edit(largest.body.id, { level: 2147483646 })).status).toBe(200);
  });

  it('rejects non-integers, null, strings and integer overflow on create and edit without losing saved data', async () => {
    const created = await create({ name: 'Preserved grade', level: 88 });
    expect(created.status).toBe(201);
    const invalid = [1.5, null, '2', '', true, 2147483648, -2147483649];
    for (const level of invalid) {
      expect((await create({ name: 'Invalid grade', level })).status).toBe(400);
      expect((await edit(created.body.id, { level })).status).toBe(400);
      expect((await get(created.body.id)).body).toEqual(created.body);
    }
    expect((await create({ name: 'Missing level' })).status).toBe(400);
    const renamed = await edit(created.body.id, { name: 'Renamed grade' });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ level: 88, name: 'Renamed grade' });
  });
});
