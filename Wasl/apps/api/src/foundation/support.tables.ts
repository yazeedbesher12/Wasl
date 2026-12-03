import type { SupportKind, SupportMap } from './entities';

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
  aiRequests: [],
};

export function mutablePatch<K extends SupportKind>(kind: K, row: SupportMap[K]): Partial<SupportMap[K]> {
  const patch: Partial<SupportMap[K]> = {};
  for (const key of SUPPORT_MUTABLE[kind]) patch[key] = row[key];
  return patch;
}

export const emptySupportTables = (): { [K in SupportKind]: SupportMap[K][] } => ({
  timetable: [], discussions: [], posts: [], devices: [], attendance: [], progress: [], skills: [], evidence: [],
  rules: [], plans: [], items: [], alerts: [], interventions: [], aiRequests: [],
});

/** Local calendar day in the school time zone (Asia/Hebron), as YYYY-MM-DD. */
export function localDay(at: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hebron', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const get = (type: string) => parts.find(p => p.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export const dayDiff = (a: string, b: string) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);
