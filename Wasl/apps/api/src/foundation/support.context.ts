import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ClassRef, PersonRef, Role } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import { requireActor } from './authorization';
import { activeStudents } from './communication.policy';
import type { SectionSubject } from './entities';
import { STORAGE } from './repositories';
import type { FoundationStorage, Repositories, StorageScope } from './repositories';

export const notFound = () => new NotFoundException('Record not found');
export const iso = (d: Date | null) => d?.toISOString() ?? null;
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export function dateOnly(value: string): Date {
  const d = new Date(value + 'T00:00:00.000Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(d.getTime()) || isoDay(d) !== value) throw new BadRequestException('Use a valid YYYY-MM-DD calendar date');
  return d;
}

/** Transaction scopes for learning support. Every scope carries a signed proof for the actor; nothing comes from the request. */
@Injectable()
export class SupportContext {
  constructor(@Inject(STORAGE) readonly storage: FoundationStorage) {}

  private scope(actor: AuthUser, kind: StorageScope['kind'], operation: NonNullable<StorageScope['assessment']>['operation'], schoolId = actor.schoolId, targetId = actor.sub, childId?: string): StorageScope {
    return { kind, userId: actor.sub, schoolId,
      subjects: { membershipId: actor.membershipId, access: { operation: 'read', ...(childId ? { childId } : {}) } },
      assessment: { membershipId: actor.membershipId, operation, targetId } };
  }
  /** Tenant read ('metadata'), or a staff write proved with 'content-write'. Students and parents write their own rows with 'metadata'. */
  run<T>(actor: AuthUser, roles: readonly Role[], work: (r: Repositories) => Promise<T>, write = false) {
    if (!actor.schoolId) throw new ForbiddenException('An active school role is required');
    const staff = actor.role === 'TEACHER' || actor.role === 'SCHOOL_ADMIN';
    return this.storage.run(this.scope(actor, 'school', write && staff ? 'content-write' : 'metadata'), async r => { await requireActor(r, actor, roles); return work(r); });
  }
  /** The question-bank pool, used for skill tags on questions. */
  staff<T>(actor: AuthUser, write: boolean, work: (r: Repositories) => Promise<T>) {
    if (!actor.schoolId) throw new ForbiddenException('An active school role is required');
    return this.storage.run(this.scope(actor, 'assessment-staff', write ? 'staff-write' : 'staff-read'), async r => { await requireActor(r, actor, ['SCHOOL_ADMIN', 'TEACHER']); return work(r); });
  }
  /** School administrator structure writes (timetable). */
  academic<T>(actor: AuthUser, work: (r: Repositories) => Promise<T>) {
    if (!actor.schoolId) throw new ForbiddenException('An active school role is required');
    return this.storage.run(this.scope(actor, 'academic-administration', 'academic-write'), async r => { await requireActor(r, actor, ['SCHOOL_ADMIN']); return work(r); });
  }
  /** A verified parent reading one linked child, possibly in another school. */
  async child<T>(actor: AuthUser, studentId: string, schoolId: string | undefined, work: (r: Repositories, student: PersonRef) => Promise<T>) {
    if (actor.role !== 'PARENT') throw new ForbiddenException();
    const link = await this.storage.run({ kind: 'parent-list', userId: actor.sub, schoolId: actor.schoolId,
      assessment: { membershipId: actor.membershipId, operation: 'discover', targetId: actor.sub } }, async r => {
      await requireActor(r, actor, ['PARENT']);
      return (await r.links.forParent(actor.sub)).find(l => l.studentId === studentId && (!schoolId || l.schoolId === schoolId));
    });
    if (!link) throw notFound();
    return this.storage.run(this.scope(actor, 'school', 'read', link.schoolId, studentId, studentId), async r => {
      await requireActor(r, actor, ['PARENT']);
      const current = (await r.links.forParent(actor.sub)).find(l => l.id === link.id && l.studentId === studentId && l.status === 'VERIFIED');
      if (!current || !(await r.schools.get(link.schoolId))?.active || !await r.people.eligible(actor.sub, 'PARENT') || !await r.people.eligible(studentId, 'STUDENT')) throw notFound();
      const student = await r.identity.directoryPersonById(studentId);
      if (!student?.active) throw notFound();
      return work(r, { id: student.id, fullName: student.fullName });
    });
  }
}

/** Classes an actor may see: all for administrators, assigned for teachers, active enrolments for students. */
export async function visibleClasses(r: Repositories, actor: Pick<AuthUser, 'sub' | 'role'>): Promise<SectionSubject[]> {
  const rows = await r.academics.list('sectionSubjects');
  if (actor.role === 'SCHOOL_ADMIN') return rows;
  if (actor.role === 'TEACHER') return rows.filter(a => a.teacherId === actor.sub);
  if (actor.role !== 'STUDENT') return [];
  const sections = new Set((await r.academics.list('enrollments')).filter(e => e.studentId === actor.sub && e.status === 'ACTIVE').map(e => e.sectionId));
  return rows.filter(a => sections.has(a.sectionId));
}
export async function staffClass(r: Repositories, actor: Pick<AuthUser, 'sub' | 'role'>, id: string, write = false): Promise<SectionSubject> {
  const a = await r.academics.get('sectionSubjects', id);
  if (!a || !(actor.role === 'SCHOOL_ADMIN' || actor.role === 'TEACHER' && a.teacherId === actor.sub)) throw notFound();
  if (write) {
    const section = await r.academics.get('sections', a.sectionId);
    const year = section && await r.academics.get('academicYears', section.academicYearId);
    if (!year) throw notFound();
    if (year.archived) throw new ConflictException('This class belongs to an archived academic year and is read-only');
  }
  return a;
}
export async function requireEnrolled(r: Repositories, assignmentId: string, studentId: string) {
  if (!(await activeStudents(r, assignmentId)).includes(studentId)) throw notFound();
}
export async function person(r: Repositories, id: string): Promise<PersonRef> {
  const p = await r.identity.directoryPersonById(id);
  return { id, fullName: p?.fullName ?? '' };
}

/** Builds class labels once per operation. */
export function classRefs(r: Repositories) {
  const cache = new Map<string, Promise<ClassRef>>();
  const build = async (id: string): Promise<ClassRef> => {
    const a = await r.academics.get('sectionSubjects', id);
    if (!a) return { sectionSubjectId: id, subjectId: '', subjectNameAr: '', subjectNameEn: '', sectionName: '', teacher: null };
    const [subject, section] = await Promise.all([r.academics.get('subjects', a.subjectId), r.academics.get('sections', a.sectionId)]);
    const teacher = a.teacherId ? await r.identity.directoryPersonById(a.teacherId) : null;
    return { sectionSubjectId: id, subjectId: a.subjectId, subjectNameAr: subject?.nameAr ?? '', subjectNameEn: subject?.nameEn ?? '', sectionName: section?.name ?? '', teacher: teacher ? { id: teacher.id, fullName: teacher.fullName } : null };
  };
  return (id: string) => { if (!cache.has(id)) cache.set(id, build(id)); return cache.get(id)!; };
}
export function people(r: Repositories) {
  const cache = new Map<string, Promise<PersonRef>>();
  return (id: string) => { if (!cache.has(id)) cache.set(id, person(r, id)); return cache.get(id)!; };
}
