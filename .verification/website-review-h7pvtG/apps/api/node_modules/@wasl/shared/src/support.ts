import type { AssessmentStatus } from './assessment';
import type { ListQuery, Page, SchoolRole } from './foundation';

/** Release 1 completion and Release 2 learning-support contracts. */
export const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const;
export type AttendanceStatus = typeof ATTENDANCE_STATUSES[number];
export const DEVICE_PLATFORMS = ['IOS', 'ANDROID', 'WEB'] as const;
export type DevicePlatform = typeof DEVICE_PLATFORMS[number];
export const CATCH_UP_STATUSES = ['ACTIVE', 'COMPLETED', 'CANCELLED'] as const;
export type CatchUpStatus = typeof CATCH_UP_STATUSES[number];
export const ALERT_KINDS = ['REPEATED_ABSENCE', 'OVERDUE_WORK', 'FALLING_AVERAGE', 'LOW_SKILL'] as const;
export type AlertKind = typeof ALERT_KINDS[number];
export const ALERT_STATUSES = ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'] as const;
export type AlertStatus = typeof ALERT_STATUSES[number];
export const INTERVENTION_STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED'] as const;
export type InterventionStatus = typeof INTERVENTION_STATUSES[number];
export type SkillLevel = 'unassessed' | 'weak' | 'developing' | 'mastered';
/** Thresholds shared by the API and every client: below 50 weak, below 80 developing. */
export const skillLevel = (score: number | null): SkillLevel => score === null ? 'unassessed' : score < 50 ? 'weak' : score < 80 ? 'developing' : 'mastered';

export interface PersonRef { id: string; fullName: string }
export interface ClassRef { sectionSubjectId: string; subjectId: string; subjectNameAr: string; subjectNameEn: string; sectionName: string; teacher: PersonRef | null }
export interface ChildContext { schoolId?: string }

// ---------- Timetable ----------
export interface TimetableSlotDto { id: string; schoolId: string; sectionSubjectId: string; weekday: number; startsAt: string; endsAt: string; room: string | null; createdAt: string }
export interface TimetableEntryDto { slot: TimetableSlotDto; class: ClassRef }
export interface TimetableSlotCreate { sectionSubjectId: string; weekday: number; startsAt: string; endsAt: string; room?: string | null }
export interface TimetableSlotUpdate { weekday?: number; startsAt?: string; endsAt?: string; room?: string | null }

// ---------- Discussions ----------
export interface DiscussionDto { id: string; schoolId: string; sectionSubjectId: string; author: PersonRef; title: string; body: string; locked: boolean; postCount: number; createdAt: string }
export interface DiscussionPostDto { id: string; discussionId: string; author: PersonRef; authorRole: SchoolRole | null; body: string; createdAt: string }
export interface DiscussionDetailDto { discussion: DiscussionDto; posts: DiscussionPostDto[] }
export interface DiscussionCreate { sectionSubjectId: string; title: string; body: string }
export type DiscussionQuery = Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'> & { sectionSubjectId?: string };

// ---------- Devices ----------
export interface DeviceRegister { token: string; platform: DevicePlatform }
export interface DeviceDto { id: string; platform: DevicePlatform; createdAt: string; lastSeenAt: string }

// ---------- CSV import ----------
export interface UserImportInput { csv: string; dryRun?: boolean }
export interface UserImportRow { line: number; email: string; role: string; outcome: 'create' | 'add-membership' | 'skip' | 'error'; message?: string }
export interface UserImportResult { applied: boolean; created: number; memberships: number; skipped: number; errors: number; rows: UserImportRow[] }

// ---------- Attendance ----------
export interface AttendanceDto { id: string; schoolId: string; sectionSubjectId: string; studentId: string; date: string; status: AttendanceStatus; note: string | null; recordedBy: string; recordedAt: string }
export interface AttendanceSheetDto { sectionSubjectId: string; date: string; entries: { student: PersonRef; record: AttendanceDto | null }[] }
export interface AttendanceSave { sectionSubjectId: string; date: string; entries: { studentId: string; status: AttendanceStatus; note?: string | null }[] }
export interface AttendanceSummaryDto { student: PersonRef; counts: Record<AttendanceStatus, number>; rate: number | null; records: (AttendanceDto & { class: ClassRef })[] }

// ---------- Lesson progress ----------
export interface LessonProgressDto { id: string; lessonId: string; studentId: string; progress: number; completedAt: string | null; lastViewedAt: string }
export interface ClassProgressDto { sectionSubjectId: string; lessons: { id: string; title: string }[]; students: { student: PersonRef; completed: number; progress: Record<string, number> }[] }

// ---------- Skills ----------
export interface SkillDto { id: string; schoolId: string; subjectId: string; code: string | null; nameAr: string; nameEn: string; description: string | null; prerequisiteIds: string[]; createdAt: string }
export interface SkillCreate { subjectId: string; nameAr: string; nameEn: string; code?: string | null; description?: string | null; prerequisiteIds?: string[] }
export interface SkillUpdate { nameAr?: string; nameEn?: string; code?: string | null; description?: string | null; prerequisiteIds?: string[] }
export interface QuestionSkillsDto { questionId: string; skillIds: string[] }
export interface SkillScoreDto { skill: SkillDto; score: number | null; level: SkillLevel; evidence: number }
export interface SkillMapDto { student: PersonRef; subjects: { subjectId: string; nameAr: string; nameEn: string; skills: SkillScoreDto[] }[] }
export interface ClassSkillMapDto { sectionSubjectId: string; skills: SkillDto[]; students: { student: PersonRef; scores: Record<string, number | null> }[] }

// ---------- Learning paths ----------
export interface PathRuleDto { id: string; schoolId: string; sectionSubjectId: string; skillId: string; threshold: number; lessonId: string | null; assessmentId: string | null; note: string | null; active: boolean; createdAt: string }
export interface PathRuleCreate { sectionSubjectId: string; skillId: string; threshold: number; lessonId?: string | null; assessmentId?: string | null; note?: string | null }
export interface PathRuleUpdate { threshold?: number; lessonId?: string | null; assessmentId?: string | null; note?: string | null; active?: boolean }
export interface LearningPathItemDto { ruleId: string; class: ClassRef; skill: SkillDto; score: number; threshold: number; note: string | null; lesson: { id: string; title: string; progress: number; done: boolean } | null; assessment: { id: string; title: string; status: AssessmentStatus; done: boolean } | null; done: boolean }
export interface LearningPathDto { student: PersonRef; items: LearningPathItemDto[] }

// ---------- Catch-up plans ----------
export interface CatchUpItemDto { id: string; planId: string; kind: 'LESSON' | 'ASSESSMENT'; lessonId: string | null; assessmentId: string | null; title: string; position: number; dueOn: string; doneAt: string | null }
export interface CatchUpPlanDto { id: string; schoolId: string; sectionSubjectId: string; class: ClassRef; student: PersonRef; createdBy: string; missedFrom: string; missedTo: string; deadline: string; studyDays: number[]; status: CatchUpStatus; note: string | null; createdAt: string; items: CatchUpItemDto[] }
export interface CatchUpPlanCreate { sectionSubjectId: string; studentId: string; missedFrom: string; missedTo: string; deadline: string; studyDays: number[]; note?: string | null }
export interface CatchUpPreviewDto { items: Omit<CatchUpItemDto, 'id' | 'planId' | 'doneAt'>[] }
export type CatchUpQuery = { sectionSubjectId?: string; studentId?: string; status?: CatchUpStatus };

// ---------- Support alerts and interventions ----------
export interface SupportAlertDto { id: string; schoolId: string; sectionSubjectId: string; class: ClassRef; student: PersonRef; kind: AlertKind; metric: number; periodKey: string; status: AlertStatus; createdAt: string; resolvedAt: string | null }
export type SupportAlertQuery = { sectionSubjectId?: string; status?: AlertStatus; studentId?: string };
export interface AlertScanResult { created: number; alerts: SupportAlertDto[] }
export interface InterventionDto { id: string; schoolId: string; alertId: string | null; sectionSubjectId: string; class: ClassRef; student: PersonRef; teacher: PersonRef; goal: string; actions: string; followUpOn: string | null; status: InterventionStatus; createdAt: string; updatedAt: string }
export interface InterventionCreate { sectionSubjectId: string; studentId: string; alertId?: string | null; goal: string; actions: string; followUpOn?: string | null }
export interface InterventionUpdate { goal?: string; actions?: string; followUpOn?: string | null; status?: InterventionStatus }
export type InterventionQuery = { sectionSubjectId?: string; studentId?: string; status?: InterventionStatus };

// ---------- Assessment scheduling ----------
export interface ScheduleCheckDto { date: string; sameDay: number; sameWeek: number; warning: boolean }

export type SupportPage<T> = Page<T>;
