import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { DeviceDto, DiscussionDetailDto, DiscussionDto, DiscussionPostDto, Page, SchoolRole } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import type { Device, Discussion, DiscussionPost } from './entities';
import type { Repositories } from './repositories';
import { SupportContext, notFound, people, requireEnrolled, visibleClasses } from './support.context';
import type { DeviceRegisterDto, DiscussionCreateDto, DiscussionListDto } from './support.dto';

const participants = ['SCHOOL_ADMIN', 'TEACHER', 'STUDENT'] as const;

@Injectable()
export class DiscussionService {
  constructor(private ctx: SupportContext) {}

  private async readable(r: Repositories, actor: AuthUser, id: string) {
    const d = await r.support.get('discussions', id);
    if (!d || !(await visibleClasses(r, actor)).some(a => a.id === d.sectionSubjectId)) throw notFound();
    return d;
  }
  /** Assigned teacher or an actively enrolled student, in an open year. Administrators moderate only. */
  private async writable(r: Repositories, actor: AuthUser, assignmentId: string) {
    const a = await r.academics.get('sectionSubjects', assignmentId);
    if (!a || !(await visibleClasses(r, actor)).some(v => v.id === assignmentId)) throw notFound();
    if (actor.role === 'SCHOOL_ADMIN') throw new ForbiddenException('Administrators moderate class discussions but do not post in them');
    if (actor.role === 'STUDENT') await requireEnrolled(r, assignmentId, actor.sub);
    const section = await r.academics.get('sections', a.sectionId);
    const year = section && await r.academics.get('academicYears', section.academicYearId);
    if (!year || year.archived) throw new ConflictException('Discussions in an archived academic year are read-only');
  }
  private async dto(r: Repositories, d: Discussion, count?: number): Promise<DiscussionDto> {
    const name = people(r);
    const postCount = count ?? (await r.support.list('posts')).filter(p => p.discussionId === d.id).length;
    return { id: d.id, schoolId: d.schoolId, sectionSubjectId: d.sectionSubjectId, author: await name(d.authorId), title: d.title, body: d.body, locked: d.locked, postCount, createdAt: d.createdAt.toISOString() };
  }
  private async roleOf(r: Repositories, userId: string): Promise<SchoolRole | null> {
    for (const role of ['TEACHER', 'STUDENT', 'SCHOOL_ADMIN'] as const) if (await r.people.eligible(userId, role)) return role;
    return null;
  }
  private async postDto(r: Repositories, p: DiscussionPost, name: ReturnType<typeof people>): Promise<DiscussionPostDto> {
    return { id: p.id, discussionId: p.discussionId, author: await name(p.authorId), authorRole: await this.roleOf(r, p.authorId), body: p.body, createdAt: p.createdAt.toISOString() };
  }

  list(actor: AuthUser, q: DiscussionListDto): Promise<Page<DiscussionDto>> {
    return this.ctx.run(actor, participants, async r => {
      const classes = new Set((await visibleClasses(r, actor)).map(a => a.id));
      const posts = await r.support.list('posts');
      const search = q.search?.toLocaleLowerCase() ?? '';
      // A feed: newest first, after relationship scope.
      const rows = (await r.support.list('discussions'))
        .filter(d => classes.has(d.sectionSubjectId) && (!q.sectionSubjectId || d.sectionSubjectId === q.sectionSubjectId) && (!search || d.title.toLocaleLowerCase().includes(search)))
        .sort((a, b) => +b.createdAt - +a.createdAt || a.id.localeCompare(b.id));
      const items = rows.slice((q.page - 1) * q.limit, q.page * q.limit);
      return { items: await Promise.all(items.map(d => this.dto(r, d, posts.filter(p => p.discussionId === d.id).length))), total: rows.length, page: q.page, limit: q.limit };
    });
  }

  get(actor: AuthUser, id: string): Promise<DiscussionDetailDto> {
    return this.ctx.run(actor, participants, async r => {
      const d = await this.readable(r, actor, id);
      const name = people(r);
      const posts = (await r.support.list('posts')).filter(p => p.discussionId === id).sort((a, b) => +a.createdAt - +b.createdAt || a.id.localeCompare(b.id));
      return { discussion: await this.dto(r, d, posts.length), posts: await Promise.all(posts.map(p => this.postDto(r, p, name))) };
    });
  }

  create(actor: AuthUser, input: DiscussionCreateDto) {
    return this.ctx.run(actor, ['TEACHER', 'STUDENT'], async r => {
      await this.writable(r, actor, input.sectionSubjectId);
      const row: Discussion = { id: randomUUID(), schoolId: actor.schoolId!, sectionSubjectId: input.sectionSubjectId, authorId: actor.sub, title: input.title, body: input.body, locked: false, createdAt: new Date() };
      return this.dto(r, await r.support.create('discussions', row), 0);
    }, true);
  }

  reply(actor: AuthUser, id: string, body: string) {
    return this.ctx.run(actor, ['TEACHER', 'STUDENT'], async r => {
      const d = await this.readable(r, actor, id);
      await this.writable(r, actor, d.sectionSubjectId);
      if (d.locked) throw new ConflictException('This discussion is locked');
      const row: DiscussionPost = { id: randomUUID(), schoolId: d.schoolId, discussionId: id, authorId: actor.sub, body, createdAt: new Date() };
      return this.postDto(r, await r.support.create('posts', row), people(r));
    }, true);
  }

  lock(actor: AuthUser, id: string, locked: boolean) {
    return this.ctx.run(actor, ['TEACHER', 'SCHOOL_ADMIN'], async r => {
      const d = await this.readable(r, actor, id);
      return this.dto(r, await r.support.update('discussions', { ...d, locked }));
    }, true);
  }

  // ---------- Push devices ----------
  private deviceDto = (d: Device): DeviceDto => ({ id: d.id, platform: d.platform, createdAt: d.createdAt.toISOString(), lastSeenAt: d.lastSeenAt.toISOString() });
  registerDevice(actor: AuthUser, input: DeviceRegisterDto) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'], async r => {
      const now = new Date();
      const existing = (await r.support.list('devices')).find(d => d.userId === actor.sub && d.token === input.token);
      if (existing) return this.deviceDto(await r.support.update('devices', { ...existing, platform: input.platform, lastSeenAt: now }));
      return this.deviceDto(await r.support.create('devices', { id: randomUUID(), schoolId: actor.schoolId!, userId: actor.sub, token: input.token, platform: input.platform, createdAt: now, lastSeenAt: now }));
    });
  }
  unregisterDevice(actor: AuthUser, token: string) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'], async r => {
      const rows = (await r.support.list('devices')).filter(d => d.userId === actor.sub && d.token === token);
      for (const row of rows) await r.support.remove('devices', row.id);
      return { count: rows.length };
    });
  }
}
