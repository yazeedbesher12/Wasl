import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Device, SupportKind, SupportMap } from './entities';
import type { SupportRepository } from './repositories';
import { mutablePatch } from './support.tables';

/** The Prisma delegates share this minimal shape; each call stays inside the operation's transaction. */
interface Delegate<T> {
  findMany(args: { where: { schoolId: string } }): Promise<T[]>;
  findFirst(args: { where: { id: string; schoolId: string } }): Promise<T | null>;
  create(args: { data: T }): Promise<T>;
  createMany(args: { data: T[] }): Promise<unknown>;
  update(args: { where: { id: string; schoolId: string }; data: Partial<T> }): Promise<T>;
  deleteMany(args: { where: { id: string; schoolId: string } }): Promise<{ count: number }>;
}

export function prismaSupport(tx: Prisma.TransactionClient, schoolId: string): SupportRepository {
  const delegates = {
    timetable: tx.timetableSlot, discussions: tx.discussion, posts: tx.discussionPost, devices: tx.device,
    attendance: tx.attendanceRecord, progress: tx.lessonViewProgress, skills: tx.skill, evidence: tx.skillEvidence,
    rules: tx.pathRule, plans: tx.catchUpPlan, items: tx.catchUpItem, alerts: tx.supportAlert, interventions: tx.interventionPlan,
    experiments: tx.lessonExperiment, experimentAttempts: tx.experimentAttempt,
    offlinePacks: tx.offlinePack,
    readingPassages: tx.readingPassage, readingAttempts: tx.readingAttempt,
    videoPublications: tx.videoPublication, videoAttempts: tx.videoAttempt,
    groupAssignments: tx.supportGroupAssignment, reviewStates: tx.spacedReviewState, misconceptionReviews: tx.misconceptionReview, aiRequests: tx.aiRequest, adaptivePools: tx.adaptivePool, adaptiveSessions: tx.adaptiveSession,
  };
  const table = <K extends SupportKind>(kind: K) => delegates[kind] as unknown as Delegate<SupportMap[K]>;
  const scoped = (row: { schoolId: string }) => { if (row.schoolId !== schoolId) throw new NotFoundException('Record not found'); };
  return {
    list: kind => table(kind).findMany({ where: { schoolId } }),
    get: (kind, id) => table(kind).findFirst({ where: { id, schoolId } }),
    create: (kind, row) => { scoped(row); return table(kind).create({ data: row }); },
    insertMany: async (kind, rows) => { rows.forEach(scoped); if (rows.length) await table(kind).createMany({ data: rows }); },
    update: (kind, row) => { scoped(row); return table(kind).update({ where: { id: row.id, schoolId }, data: mutablePatch(kind, row) }); },
    remove: async (kind, id) => {
      if ((await table(kind).deleteMany({ where: { id, schoolId } })).count !== 1) throw new NotFoundException('Record not found');
    },
    prerequisites: () => tx.skillPrerequisite.findMany({ where: { schoolId } }),
    replacePrerequisites: async (skillId, rows) => {
      rows.forEach(scoped);
      await tx.skillPrerequisite.deleteMany({ where: { schoolId, skillId } });
      if (rows.length) await tx.skillPrerequisite.createMany({ data: rows });
    },
    questionSkills: ids => tx.questionSkill.findMany({ where: { schoolId, ...(ids ? { questionId: { in: ids } } : {}) } }),
    replaceQuestionSkills: async (questionId, rows) => {
      rows.forEach(scoped);
      await tx.questionSkill.deleteMany({ where: { schoolId, questionId } });
      if (rows.length) await tx.questionSkill.createMany({ data: rows });
    },
    pushTargets: async ids => ids.length ? tx.$queryRaw<{ userId: string; token: string; platform: Device['platform'] }[]>`
      SELECT user_id AS "userId", token, platform::text AS platform
      FROM wasl_support.push_targets(${schoolId}::uuid, ${ids}::uuid[])` : [],
    sectionLoad: async (assignmentId, day) => {
      const [row] = await tx.$queryRaw<{ sameDay: number | null; sameWeek: number | null }[]>`
        SELECT same_day AS "sameDay", same_week AS "sameWeek"
        FROM wasl_support.section_load(${schoolId}::uuid, ${assignmentId}::uuid, ${day}::date)`;
      return { sameDay: row?.sameDay ?? 0, sameWeek: row?.sameWeek ?? 0 };
    },
  };
}
