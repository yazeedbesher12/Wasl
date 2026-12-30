import type { SupportKind, SupportMap } from './entities';
import { schoolCalendarDay } from '@wasl/shared';

/** The only columns an update may change. Mirrors the column grants in the learning-support migration. */
export const SUPPORT_MUTABLE: { [K in SupportKind]: readonly (keyof SupportMap[K])[] } = {
  timetable: ['weekday', 'startsAt', 'endsAt', 'room'],
  discussions: ['locked'],
  posts: [],
  devices: ['platform', 'lastSeenAt'],
  attendance: ['status', 'note', 'recordedBy', 'recordedAt'],
  progress: ['progress', 'completedAt', 'lastViewedAt'],
  skills: ['code', 'nameAr', 'nameEn', 'description'],
  evidence: [],
  rules: ['threshold', 'lessonId', 'assessmentId', 'note', 'active'],
  plans: ['status', 'note'],
  items: ['doneAt'],
  alerts: ['status', 'metric', 'resolvedAt'],
  interventions: ['goal', 'actions', 'followUpOn', 'status', 'updatedAt'],
  experiments: [], experimentAttempts: [], offlinePacks: ['state'], readingPassages: [], readingAttempts: [], videoPublications: [], videoAttempts: ['state'], groupAssignments: [], reviewStates: ['state'], misconceptionReviews: [], adaptivePools: [], adaptiveSessions: ['state'],
  aiRequests: [],
};

export function mutablePatch<K extends SupportKind>(kind: K, row: SupportMap[K]): Partial<SupportMap[K]> {
  const patch: Partial<SupportMap[K]> = {};
  for (const key of SUPPORT_MUTABLE[kind]) patch[key] = row[key];
  return patch;
}

export const emptySupportTables = (): { [K in SupportKind]: SupportMap[K][] } => ({
  timetable: [], discussions: [], posts: [], devices: [], attendance: [], progress: [], skills: [], evidence: [],
  experiments: [], experimentAttempts: [], offlinePacks: [], readingPassages: [], readingAttempts: [], videoPublications: [], videoAttempts: [], groupAssignments: [], reviewStates: [], misconceptionReviews: [], rules: [], plans: [], items: [], alerts: [], interventions: [], aiRequests: [], adaptivePools: [], adaptiveSessions: [],
});

/** Local calendar day in the school time zone (Asia/Hebron), as YYYY-MM-DD. */
export const localDay = schoolCalendarDay;
export const dayDiff = (a: string, b: string) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);
