import { ConflictException, NotFoundException } from '@nestjs/common';
import type { SupportKind, SupportMap } from './entities';
import type { MemoryState } from './memory.seed';
import type { SupportRepository } from './repositories';
import { dayDiff, localDay, mutablePatch } from './support.tables';

/** Development storage: school scoping and uniqueness here, relationship rules in the services (as in prisma, plus RLS). */
export function memorySupport(s: MemoryState, schoolId: string | null): SupportRepository {
  const scoped = (row: { schoolId: string }) => schoolId !== null && row.schoolId === schoolId;
  const missing = () => new NotFoundException('Record not found');
  const conflict = () => new ConflictException('A record with these unique fields already exists');
  const table = <K extends SupportKind>(kind: K) => s.support[kind] as SupportMap[K][];
  const unique = <K extends SupportKind>(kind: K, row: SupportMap[K]) => {
    const rows = table(kind) as SupportMap[K][];
    if (rows.some(r => r.id === row.id)) throw conflict();
    const same = (keys: string[]) => rows.some(r => keys.every(k => (r as unknown as Record<string, unknown>)[k] instanceof Date
      ? +((r as unknown as Record<string, Date>)[k]) === +((row as unknown as Record<string, Date>)[k])
      : (r as unknown as Record<string, unknown>)[k] === (row as unknown as Record<string, unknown>)[k]));
    const keys: Partial<Record<SupportKind, string[]>> = {
      experimentAttempts: ['experimentId', 'studentId'],
      offlinePacks: ['lessonId', 'poolId', 'studentId'],
      videoAttempts: ['videoId', 'studentId'],
      groupAssignments: ['sectionSubjectId', 'skillId', 'lessonId', 'studentId'],
      reviewStates: ['sectionSubjectId', 'studentId'], adaptiveSessions: ['poolId', 'studentId'],
      devices: ['schoolId', 'userId', 'token'], attendance: ['sectionSubjectId', 'studentId', 'date'], progress: ['lessonId', 'studentId'],
      evidence: ['assessmentId', 'studentId', 'skillId'], alerts: ['sectionSubjectId', 'studentId', 'kind', 'periodKey'],
    };
    if (keys[kind] && same(keys[kind]!)) throw conflict();
  };
  const insert = <K extends SupportKind>(kind: K, row: SupportMap[K]) => {
    if (!scoped(row)) throw missing();
    unique(kind, row);
    table(kind).push(row);
    return row;
  };
  return {
    list: async kind => table(kind).filter(scoped),
    get: async (kind, id) => table(kind).find(r => r.id === id && scoped(r)) ?? null,
    create: async (kind, row) => insert(kind, row),
    insertMany: async (kind, rows) => { for (const row of rows) insert(kind, row); },
    update: async (kind, row) => {
      const current = table(kind).find(r => r.id === row.id && scoped(r));
      if (!current || !scoped(row)) throw missing();
      Object.assign(current, mutablePatch(kind, row));
      return current;
    },
    remove: async (kind, id) => {
      const rows = table(kind);
      const index = rows.findIndex(r => r.id === id && scoped(r));
      if (index < 0) throw missing();
      rows.splice(index, 1);
    },
    prerequisites: async () => s.prerequisites.filter(scoped),
    replacePrerequisites: async (skillId, rows) => {
      if (rows.some(r => !scoped(r) || r.skillId !== skillId || r.prerequisiteId === skillId)) throw missing();
      s.prerequisites = s.prerequisites.filter(r => !(scoped(r) && r.skillId === skillId)).concat(rows);
    },
    questionSkills: async ids => s.questionSkills.filter(r => scoped(r) && (!ids || ids.includes(r.questionId))),
    replaceQuestionSkills: async (questionId, rows) => {
      if (rows.some(r => !scoped(r) || r.questionId !== questionId)) throw missing();
      s.questionSkills = s.questionSkills.filter(r => !(scoped(r) && r.questionId === questionId)).concat(rows);
    },
    pushTargets: async ids => {
      const users = new Set(s.notifications.filter(n => scoped(n) && ids.includes(n.id)).map(n => n.userId));
      return s.support.devices.filter(d => users.has(d.userId)).map(d => ({ userId: d.userId, token: d.token, platform: d.platform }));
    },
    sectionLoad: async (assignmentId, day) => {
      const assignment = s.academics.sectionSubjects.find(a => a.id === assignmentId && scoped(a));
      if (!assignment) return { sameDay: 0, sameWeek: 0 };
      const peers = new Set(s.academics.sectionSubjects.filter(a => scoped(a) && a.sectionId === assignment.sectionId).map(a => a.id));
      const due = s.assessments.filter(a => scoped(a) && peers.has(a.sectionSubjectId) && a.dueAt && !['DRAFT', 'ARCHIVED'].includes(a.status)).map(a => localDay(a.dueAt!));
      return { sameDay: due.filter(d => d === day).length, sameWeek: due.filter(d => Math.abs(dayDiff(d, day)) <= 3).length };
    },
  };
}
