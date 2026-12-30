import type { EnrollmentStatus, LinkStatus, Locale, QuestionType, ResourceType, Role } from '@wasl/shared';
import type { AssessmentStatus, AssessmentType, SubmissionStatus } from '@wasl/shared';
import type { FilePurpose, NotificationPayload, NotificationType } from '@wasl/shared';
import type { AlertKind, AlertStatus, AttendanceStatus, CatchUpStatus, DevicePlatform, InterventionStatus } from '@wasl/shared';

// Persistence entities mirror schema.prisma. Dates remain Date objects inside adapters.
export interface School { id: string; name: string; nameAr: string | null; locale: Locale; active: boolean; createdAt: Date }
export interface PersonProfile { id: string; email: string; fullName: string; preferredLanguage: Locale; active: boolean; createdAt: Date }
export interface Person extends PersonProfile { passwordHash: string }
export interface Membership { id: string; userId: string; schoolId: string | null; role: Role; active: boolean; createdAt: Date }
export interface ParentLink { id: string; schoolId: string; parentId: string; studentId: string; status: LinkStatus; verifiedAt: Date | null; createdAt: Date }
export interface SessionFamily { id: string; userId: string; revokedAt: Date | null }
export type ActivityAction = 'SCHOOL_CREATED' | 'SCHOOL_UPDATED' | 'SCHOOL_SUSPENDED' | 'SCHOOL_REACTIVATED' | 'ADMIN_ASSIGNED';
export interface ActivityEvent { id: string; actorId: string; action: ActivityAction; schoolId: string | null; targetUserId: string | null; fields: string[]; createdAt: Date }
export interface RefreshRecord { id: string; userId: string; familyId: string; tokenHash: string; expiresAt: Date; revokedAt: Date | null; createdAt: Date }
export interface AcademicYear { id: string; schoolId: string; name: string; startDate: Date; endDate: Date; archived: boolean }
export interface Semester { id: string; schoolId: string; academicYearId: string; name: string; startDate: Date; endDate: Date }
export interface Grade { id: string; schoolId: string; name: string; level: number }
export interface Section { id: string; schoolId: string; gradeId: string; academicYearId: string; name: string }
export interface Subject { id: string; schoolId: string; nameAr: string; nameEn: string; code: string | null }
export interface SectionSubject { id: string; schoolId: string; sectionId: string; subjectId: string; teacherId: string | null }
export interface Enrollment { id: string; schoolId: string; sectionId: string; studentId: string; status: EnrollmentStatus; createdAt: Date }
export interface MisconceptionReviewRow {
  id: string; schoolId: string; sectionSubjectId: string; sessionId: string; patternId: string;
  decision: string; replacementId: string | null; note: string; reviewedBy: string; createdAt: Date;
}
export interface AdaptivePool {
  id: string; schoolId: string; sectionSubjectId: string; unitId: string; createdBy: string;
  title: string; mode: 'DIAGNOSTIC' | 'PRACTICE'; limit: number; snapshot: string;
}
export interface AdaptiveSession {
  id: string; schoolId: string; sectionSubjectId: string; poolId: string; studentId: string; state: string;
}
export interface Unit { id: string; schoolId: string; sectionSubjectId: string; title: string; order: number }
export type PublishStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export interface Lesson { id: string; schoolId: string; unitId: string; title: string; body: string | null; order: number; status: PublishStatus; publishedAt: Date | null }
export interface Resource { id: string; schoolId: string; lessonId: string | null; type: ResourceType; title: string; storageKey: string | null; url: string | null; offlineAllowed: boolean; createdAt: Date }
export interface QuestionBank { id: string; schoolId: string; subjectId: string; ownerId: string; name: string }
export interface Question { id: string; schoolId: string; questionBankId: string; type: QuestionType; text: string; points: number }
export interface QuestionOption { id: string; schoolId: string; questionId: string; text: string; isCorrect: boolean }
export interface QuestionWithOptions extends Question { options: QuestionOption[] }
export interface SafeQuestionWithOptions extends Question { options: Omit<QuestionOption, 'isCorrect'>[] }
export interface AcademicMap { academicYears: AcademicYear; semesters: Semester; grades: Grade; sections: Section; subjects: Subject; sectionSubjects: SectionSubject; enrollments: Enrollment }
export type AcademicKind = keyof AcademicMap;
export interface Assessment { id: string; schoolId: string; sectionSubjectId: string; type: AssessmentType; title: string; instructions: string | null; opensAt: Date | null; dueAt: Date | null; status: AssessmentStatus; resultsReleasedAt: Date | null; createdAt: Date }
export interface AssessmentQuestion { schoolId: string; assessmentId: string; questionId: string; order: number }
export interface Submission { id: string; schoolId: string; assessmentId: string; studentId: string; clientId: string | null; status: SubmissionStatus; submittedAt: Date | null; score: number | null; feedback: string | null; gradedAt: Date | null }
export interface Answer { id: string; schoolId: string; submissionId: string; questionId: string; response: string | null; fileKey: string | null; score: number | null }
export interface SubmissionWithAnswers extends Submission { answers: Answer[] }
export interface FileObject { id: string; schoolId: string; ownerId: string; purpose: FilePurpose; lessonId: string | null; assessmentId: string | null; storageKey: string; storageDriver: string; originalName: string; contentType: string; size: number; sha256: string; createdAt: Date }
export interface Announcement { id: string; schoolId: string; authorId: string; sectionSubjectId: string | null; title: string; body: string; status: PublishStatus; publishedAt: Date | null; createdAt: Date }
export interface Notification { id: string; schoolId: string; userId: string; type: NotificationType; payload: NotificationPayload; readAt: Date | null; createdAt: Date }

// Release 1 completion and Release 2 learning support.
export interface TimetableSlot { id: string; schoolId: string; sectionSubjectId: string; weekday: number; startsAt: string; endsAt: string; room: string | null; createdAt: Date }
export interface Discussion { id: string; schoolId: string; sectionSubjectId: string; authorId: string; title: string; body: string; locked: boolean; createdAt: Date }
export interface DiscussionPost { id: string; schoolId: string; discussionId: string; authorId: string; body: string; createdAt: Date }
export interface Device { id: string; schoolId: string; userId: string; token: string; platform: DevicePlatform; createdAt: Date; lastSeenAt: Date }
export interface AttendanceRecord { id: string; schoolId: string; sectionSubjectId: string; studentId: string; date: Date; status: AttendanceStatus; note: string | null; recordedBy: string; recordedAt: Date }
export interface LessonViewProgress { id: string; schoolId: string; lessonId: string; studentId: string; progress: number; completedAt: Date | null; lastViewedAt: Date }
export interface Skill { id: string; schoolId: string; subjectId: string; code: string | null; nameAr: string; nameEn: string; description: string | null; createdBy: string; createdAt: Date }
export interface SkillPrerequisite { schoolId: string; skillId: string; prerequisiteId: string }
export interface QuestionSkill { schoolId: string; questionId: string; skillId: string }
export interface SkillEvidence { id: string; schoolId: string; studentId: string; sectionSubjectId: string; assessmentId: string; skillId: string | null; earned: number; possible: number; recordedAt: Date }
export interface PathRule { id: string; schoolId: string; sectionSubjectId: string; skillId: string; threshold: number; lessonId: string | null; assessmentId: string | null; note: string | null; active: boolean; createdBy: string; createdAt: Date }
export interface CatchUpPlan { id: string; schoolId: string; sectionSubjectId: string; studentId: string; createdBy: string; missedFrom: Date; missedTo: Date; deadline: Date; studyDays: number[]; status: CatchUpStatus; note: string | null; createdAt: Date }
export interface CatchUpItem { id: string; schoolId: string; planId: string; kind: 'LESSON' | 'ASSESSMENT'; lessonId: string | null; assessmentId: string | null; position: number; dueOn: Date; doneAt: Date | null }
export interface SupportAlert { id: string; schoolId: string; sectionSubjectId: string; studentId: string; kind: AlertKind; metric: number; periodKey: string; status: AlertStatus; createdAt: Date; resolvedAt: Date | null }
export interface InterventionPlan { id: string; schoolId: string; alertId: string | null; sectionSubjectId: string; studentId: string; teacherId: string; goal: string; actions: string; followUpOn: Date | null; status: InterventionStatus; createdAt: Date; updatedAt: Date }
/** Rows addressed by a single id, written through the generic support table API. */
export type AiRequestKind = 'TUTOR' | 'QUESTIONS' | 'SUMMARY' | 'RUBRIC';
export interface AiRequest { id: string; schoolId: string; userId: string; kind: AiRequestKind; inputTokens: number; outputTokens: number; createdAt: Date }
export interface ReviewState { id: string; schoolId: string; sectionSubjectId: string; studentId: string; state: string }
export interface SupportGroupAssignmentRow {
  id: string; schoolId: string; sectionSubjectId: string; skillId: string; lessonId: string; studentId: string; createdBy: string; createdAt: Date;
}
export interface VideoPublication {
  id: string; schoolId: string; sectionSubjectId: string; lessonId: string; sealedSetup: string; createdAt: Date; createdBy: string;
}
export interface VideoAttemptRow {
  id: string; schoolId: string; sectionSubjectId: string; videoId: string; studentId: string; state: string;
}
export interface ReadingPassageRow {
  id: string; schoolId: string; sectionSubjectId: string; lessonId: string; text: string; createdBy: string; createdAt: Date;
}
export interface ReadingAttemptRow {
  id: string; schoolId: string; sectionSubjectId: string; passageId: string; studentId: string; report: string; createdAt: Date;
}
export interface OfflinePackRow {
  id: string; schoolId: string; sectionSubjectId: string; lessonId: string; poolId: string; studentId: string; state: string;
}
export interface LessonExperiment {
  id: string; schoolId: string; sectionSubjectId: string; lessonId: string; kind: import('@wasl/shared').ExperimentKind;
  instruction: string; createdAt: Date; createdBy: string;
}
export interface ExperimentAttempt {
  id: string; schoolId: string; sectionSubjectId: string; experimentId: string; studentId: string; result: string;
}
export interface SupportMap { experiments: LessonExperiment; experimentAttempts: ExperimentAttempt; offlinePacks: OfflinePackRow; readingPassages: ReadingPassageRow; readingAttempts: ReadingAttemptRow; videoPublications: VideoPublication; videoAttempts: VideoAttemptRow; groupAssignments: SupportGroupAssignmentRow; reviewStates: ReviewState; misconceptionReviews: MisconceptionReviewRow; adaptivePools: AdaptivePool; adaptiveSessions: AdaptiveSession; aiRequests: AiRequest; timetable: TimetableSlot; discussions: Discussion; posts: DiscussionPost; devices: Device; attendance: AttendanceRecord; progress: LessonViewProgress; skills: Skill; evidence: SkillEvidence; rules: PathRule; plans: CatchUpPlan; items: CatchUpItem; alerts: SupportAlert; interventions: InterventionPlan }
export type SupportKind = keyof SupportMap;
