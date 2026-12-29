export interface Schedule { due: string; interval: number; streak: number }
export interface ReviewItem { poolId: string; id: string; skillId: string; helped: boolean; optionId?: string; correct?: boolean; nextDue?: string }
export interface ReviewData { skills: Record<string, Schedule>; used: { poolId: string; id: string }[]; session?: { day: string; items: ReviewItem[] } }
export const REVIEW_INTERVALS = [1, 3, 7, 14, 30, 60] as const;
export function reschedule(previous: Schedule, today: string, correct: boolean, helped: boolean): Schedule {
  const streak = correct && !helped ? Math.min(previous.streak + 1, REVIEW_INTERVALS.length) : 0;
  const interval = streak ? REVIEW_INTERVALS[streak - 1] : 1;
  const date = new Date(today + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + interval);
  return { due: date.toISOString().slice(0, 10), interval, streak };
}

export async function pendingReview(r: import('./repositories').Repositories, studentId: string, classId?: string) {
  for (const row of await r.support.list('reviewStates')) {
    if (row.studentId !== studentId || classId && row.sectionSubjectId !== classId ||
        !(JSON.parse(row.state) as ReviewData).session?.items.some(i => !i.optionId)) continue;
    const cls = await r.academics.get('sectionSubjects', row.sectionSubjectId);
    const section = cls && await r.academics.get('sections', cls.sectionId);
    const year = section && await r.academics.get('academicYears', section.academicYearId);
    if (year && !year.archived) return true;
  }
  return false;
}
