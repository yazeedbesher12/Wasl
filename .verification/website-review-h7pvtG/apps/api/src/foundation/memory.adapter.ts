import { memoryFiles, memoryCommunication } from './communication.memory.repository';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AcademicKind, AcademicMap, Membership, Person, PersonProfile } from './entities';
import type { FoundationStorage, Repositories, StorageScope } from './repositories';
import type { MemoryState } from './memory.seed';
import { memoryAssessments } from './assessment.memory.repository';
import { memorySupport } from './support.memory.repository';

const missing = () => new NotFoundException('Record not found');
const profile = ({ id, email, fullName, preferredLanguage, active, createdAt }: Person): PersonProfile => ({ id, email, fullName, preferredLanguage, active, createdAt });
const credential = (user: Person | undefined) => user && { id: user.id, email: user.email, active: user.active, passwordHash: user.passwordHash };
/** Serialized copy-on-write units of work: failures roll back and refresh claims cannot race. */
export class MemoryStorage implements FoundationStorage {
  readonly driver = 'memory' as const; private tail: Promise<void> = Promise.resolve();
  constructor(private state: MemoryState) {}
  async ready() { if (!Array.isArray(this.state.schools) || !Array.isArray(this.state.users)) throw new Error('Memory storage is unavailable'); }
  async run<T>(scope: StorageScope, work: (r: Repositories) => Promise<T>): Promise<T> {
    let release!: () => void; const previous = this.tail; this.tail = new Promise<void>(resolve => { release = resolve; }); await previous;
    try { const draft = structuredClone(this.state); const result = structuredClone(await work(this.repositories(draft, scope))); this.state = draft; return result; }
    finally { release(); }
  }
  private repositories(s: MemoryState, scope: StorageScope): Repositories {
    const scoped = (row: { schoolId: string | null }) => scope.schoolId !== null && row.schoolId === scope.schoolId;
    const unique = (duplicate: boolean) => { if (duplicate) throw new ConflictException('A record with these unique fields already exists'); };
    const reference = (exists: unknown) => { if (!exists) throw new NotFoundException('Referenced record not found'); };
    const person = (id: string) => s.users.find(u => u.id === id);
    const eligible = (userId: string, role: Membership['role']) => !!person(userId)?.active && s.memberships.some(m => scoped(m) && m.userId === userId && m.role === role && m.active);
    const putAcademic = <K extends AcademicKind>(kind: K, row: AcademicMap[K], create: boolean): AcademicMap[K] => {
      if (!scoped(row)) throw missing();
      const table = s.academics[kind] as AcademicMap[K][]; const index = table.findIndex(r => r.id === row.id && scoped(r));
      if (create) unique(table.some(r => r.id === row.id)); else if (index < 0) throw missing();
      reference(s.schools.find(r => r.id === row.schoolId));
      const others = table.filter(r => r.id !== row.id);
      switch (kind) {
        case 'academicYears': { const r = row as AcademicMap['academicYears']; unique((others as AcademicMap['academicYears'][]).some(v => v.schoolId === r.schoolId && v.name === r.name)); break; }
        case 'semesters': { const r = row as AcademicMap['semesters']; reference(s.academics.academicYears.find(v => v.id === r.academicYearId && scoped(v))); break; }
        case 'grades': { const r = row as AcademicMap['grades']; unique((others as AcademicMap['grades'][]).some(v => v.schoolId === r.schoolId && v.level === r.level)); break; }
        case 'sections': { const r = row as AcademicMap['sections']; reference(s.academics.grades.find(v => v.id === r.gradeId && scoped(v))); reference(s.academics.academicYears.find(v => v.id === r.academicYearId && scoped(v))); unique((others as AcademicMap['sections'][]).some(v => v.gradeId === r.gradeId && v.academicYearId === r.academicYearId && v.name === r.name)); break; }
        case 'sectionSubjects': { const r = row as AcademicMap['sectionSubjects']; reference(s.academics.sections.find(v => v.id === r.sectionId && scoped(v))); reference(s.academics.subjects.find(v => v.id === r.subjectId && scoped(v))); if (r.teacherId) reference(eligible(r.teacherId, 'TEACHER')); unique((others as AcademicMap['sectionSubjects'][]).some(v => v.sectionId === r.sectionId && v.subjectId === r.subjectId)); break; }
        case 'enrollments': { const r = row as AcademicMap['enrollments']; reference(s.academics.sections.find(v => v.id === r.sectionId && scoped(v))); reference(person(r.studentId)); unique((others as AcademicMap['enrollments'][]).some(v => v.sectionId === r.sectionId && v.studentId === r.studentId)); break; }
      }
      if (create) table.push(row); else table[index] = row;
      return row;
    };
    return {
      files: memoryFiles(s, scope.schoolId),
      communication: memoryCommunication(s, scope.schoolId, scope.userId),
      assessments: memoryAssessments(s, scope.schoolId),
      support: memorySupport(s, scope.schoolId),
      identity: {
        directoryPersonById: async id => { const user = person(id); return user ? { id: user.id, fullName: user.fullName, active: user.active } : null; },
        personById: async id => { const user = person(id); return user ? profile(user) : null; },
        personByEmail: async email => { const user = s.users.find(u => u.email === email); return user ? profile(user) : null; },
        membershipsFor: async id => s.memberships.filter(m => m.userId === id),
        createPerson: async row => { unique(s.users.some(u => u.email === row.email || u.id === row.id)); s.users.push(row); return profile(row); },
        updateProfile: async (id, patch) => { const user = person(id); if (!user) throw missing(); Object.assign(user, patch); return profile(user); },
      },
      get authentication(): Repositories['authentication'] {
        if (scope.kind !== 'authentication') throw new ForbiddenException();
        return {
          credentialById: async id => credential(person(id)) ?? null,
          credentialByEmail: async email => credential(s.users.find(u => u.email === email)) ?? null,
          createFamily: async (id, userId) => {
            reference(person(userId));
            unique(s.sessionFamilies.some(f => f.id === id));
            s.sessionFamilies.push({ id, userId, revokedAt: null });
          },
          familyActive: async (id, userId) => s.sessionFamilies.some(f => f.id === id && f.userId === userId && !f.revokedAt),
          claimFamily: async (id, userId) => s.sessionFamilies.some(f => f.id === id && f.userId === userId && !f.revokedAt),
          revokeFamily: async (id, userId, at) => {
            const family = s.sessionFamilies.find(f => f.id === id && f.userId === userId && !f.revokedAt);
            if (family) family.revokedAt = at;
          },
          refreshByHash: async hash => {
            const token = s.refresh.find(t => t.tokenHash === hash);
            return token ? { userId: token.userId, familyId: token.familyId, expiresAt: token.expiresAt, revokedAt: token.revokedAt } : null;
          },
          createRefresh: async row => { reference(s.sessionFamilies.some(f => f.id === row.familyId && f.userId === row.userId)); unique(s.refresh.some(t => t.tokenHash === row.tokenHash || t.id === row.id)); s.refresh.push(row); },
          consumeRefresh: async (hash, at) => { const token = s.refresh.find(t => t.tokenHash === hash && !t.revokedAt && t.expiresAt > at); if (!token) return false; token.revokedAt = at; return true; },
        };
      },
      get activity(): Repositories['activity'] {
        if (scope.kind !== 'platform') throw new ForbiddenException();
        s.activity ??= [];
        return {
          record: async row => { if (row.actorId !== scope.userId) throw new ForbiddenException(); reference(person(row.actorId)); unique(s.activity.some(v => v.id === row.id)); s.activity.push(row); },
          list: async ({ schoolId, action, skip, take }) => {
            const rows = s.activity.filter(v => (!schoolId || v.schoolId === schoolId) && (!action || v.action === action))
              .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
            return { rows: rows.slice(skip, skip + take), total: rows.length };
          },
        };
      },
      schools: {
        list: async () => { if (scope.kind !== 'platform') throw new ForbiddenException(); return s.schools; },
        get: async id => s.schools.find(v => v.id === id) ?? null,
        create: async row => { if (scope.kind !== 'platform') throw new ForbiddenException(); unique(s.schools.some(v => v.id === row.id)); s.schools.push(row); return row; },
        update: async (id, patch) => { if (scope.kind !== 'platform') throw new ForbiddenException(); const row = s.schools.find(v => v.id === id); if (!row) throw missing(); Object.assign(row, patch); return row; },
        countPeople: async (id, role) => new Set(s.memberships.filter(m => m.schoolId === id && m.role === role && m.active && person(m.userId)?.active).map(m => m.userId)).size,
      },
      people: {
        memberships: async () => s.memberships.filter(scoped), eligible: async (id, role) => eligible(id, role),
        createMembership: async row => { if (!scoped(row) || row.role === 'PLATFORM_ADMIN') throw missing(); reference(person(row.userId)); reference(s.schools.find(v => v.id === row.schoolId)); unique(s.memberships.some(m => m.id === row.id || m.userId === row.userId && m.schoolId === row.schoolId && m.role === row.role)); s.memberships.push(row); return row; },
        setMembershipActive: async (id, active) => { const row = s.memberships.find(m => m.id === id && scoped(m)); if (!row) throw missing(); row.active = active; return row; },
      },
      academics: {
        list: async <K extends AcademicKind>(kind: K) => (s.academics[kind] as AcademicMap[K][]).filter(scoped),
        get: async <K extends AcademicKind>(kind: K, id: string) => (s.academics[kind] as AcademicMap[K][]).find(v => v.id === id && scoped(v)) ?? null,
        create: async (kind, row) => putAcademic(kind, row, true), update: async (kind, row) => putAcademic(kind, row, false),
      },
      content: {
        listUnits: async () => s.units.filter(scoped),
        getUnit: async id => s.units.find(row => row.id === id && scoped(row)) ?? null,
        createUnit: async row => { if (!scoped(row)) throw missing(); reference(s.academics.sectionSubjects.find(v => v.id === row.sectionSubjectId && scoped(v))); unique(s.units.some(v => v.id === row.id)); s.units.push(row); return row; },
        updateUnit: async row => { const index = s.units.findIndex(v => v.id === row.id && scoped(v)); if (index < 0 || !scoped(row)) throw missing(); reference(s.academics.sectionSubjects.find(v => v.id === row.sectionSubjectId && scoped(v))); s.units[index] = row; return row; },
        listLessons: async () => s.lessons.filter(scoped),
        getLesson: async id => s.lessons.find(row => row.id === id && scoped(row)) ?? null,
        createLesson: async row => { if (!scoped(row)) throw missing(); reference(s.units.find(v => v.id === row.unitId && scoped(v))); unique(s.lessons.some(v => v.id === row.id)); s.lessons.push(row); return row; },
        updateLesson: async row => { const index = s.lessons.findIndex(v => v.id === row.id && scoped(v)); if (index < 0 || !scoped(row)) throw missing(); reference(s.units.find(v => v.id === row.unitId && scoped(v))); s.lessons[index] = row; return row; },
        listResources: async () => s.resources.filter(scoped),
        getResource: async id => s.resources.find(row => row.id === id && scoped(row)) ?? null,
        createResource: async row => { if (!scoped(row)) throw missing(); if (row.lessonId) reference(s.lessons.find(v => v.id === row.lessonId && scoped(v))); unique(s.resources.some(v => v.id === row.id)); s.resources.push(row); return row; },
        updateResource: async row => { const index = s.resources.findIndex(v => v.id === row.id && scoped(v)); if (index < 0 || !scoped(row)) throw missing(); if (row.lessonId) reference(s.lessons.find(v => v.id === row.lessonId && scoped(v))); s.resources[index] = row; return row; },
      },
      questions: {
        listBanks: async () => s.questionBanks.filter(scoped),
        getBank: async id => s.questionBanks.find(row => row.id === id && scoped(row)) ?? null,
        createBank: async row => { if (!scoped(row)) throw missing(); reference(s.academics.subjects.find(v => v.id === row.subjectId && scoped(v))); reference(eligible(row.ownerId, 'TEACHER')); unique(s.questionBanks.some(v => v.id === row.id)); s.questionBanks.push(row); return row; },
        updateBank: async row => { const index = s.questionBanks.findIndex(v => v.id === row.id && scoped(v)); if (index < 0 || !scoped(row)) throw missing(); reference(s.academics.subjects.find(v => v.id === row.subjectId && scoped(v))); reference(eligible(row.ownerId, 'TEACHER')); s.questionBanks[index] = row; return row; },
        listQuestions: async () => s.questions.filter(scoped),
        getQuestion: async id => s.questions.find(row => row.id === id && scoped(row)) ?? null,
        listSafeQuestions: async () => s.questions.filter(scoped).map(q => ({ ...q, options: q.options.map(({ isCorrect: _key, ...option }) => option) })),
        getSafeQuestion: async id => {
          const q = s.questions.find(row => row.id === id && scoped(row));
          return q ? { ...q, options: q.options.map(({ isCorrect: _key, ...option }) => option) } : null;
        },
        createQuestion: async (row, options) => { if (!scoped(row) || options.some(v => !scoped(v) || v.questionId !== row.id)) throw missing(); reference(s.questionBanks.find(v => v.id === row.questionBankId && scoped(v))); unique(s.questions.some(v => v.id === row.id)); unique(new Set(options.map(v => v.id)).size !== options.length); const result = { ...row, options }; s.questions.push(result); return result; },
        updateQuestion: async (row, options) => { const index = s.questions.findIndex(v => v.id === row.id && scoped(v)); if (index < 0 || !scoped(row) || options.some(v => !scoped(v) || v.questionId !== row.id)) throw missing(); reference(s.questionBanks.find(v => v.id === row.questionBankId && scoped(v))); unique(new Set(options.map(v => v.id)).size !== options.length); const result = { ...row, options }; s.questions[index] = result; return result; },
        isQuestionLocked: async id => s.assessmentQuestions.some(q => q.questionId === id && scoped(q) && s.assessments.some(a => a.id === q.assessmentId && scoped(a) && a.status !== 'DRAFT')),
      },
      links: {
        list: async () => s.links.filter(scoped),
        forParent: async id => id === scope.userId ? s.links.filter(l => l.parentId === id && l.status === 'VERIFIED' && (scope.kind === 'parent-list' || scoped(l))) : [],
        get: async id => s.links.find(l => l.id === id && scoped(l)) ?? null,
        create: async row => { if (!scoped(row)) throw missing(); reference(eligible(row.parentId, 'PARENT')); reference(eligible(row.studentId, 'STUDENT')); unique(s.links.some(l => l.id === row.id || l.parentId === row.parentId && l.studentId === row.studentId)); s.links.push(row); return row; },
        update: async row => { const index = s.links.findIndex(l => l.id === row.id && scoped(l)); if (index < 0 || !scoped(row)) throw missing(); s.links[index] = row; return row; },
      },
    };
  }
}
