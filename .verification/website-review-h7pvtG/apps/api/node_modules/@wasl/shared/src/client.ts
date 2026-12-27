import type { AnnouncementCreate, AnnouncementDto, AnnouncementQuery, AnnouncementUpdate, FileDto, NotificationDto, NotificationQuery, ParentFileContext } from './communication';
import type { LoginResponse, MeDto, TokenPair } from './index';
import { ACADEMIC_PATHS } from './foundation';
import type { AcademicCreate, AcademicDtoMap, AcademicKind, AcademicOverviewDto, AcademicUpdate, ChildDto, ClassDto, LessonCreate, LessonDto, LessonUpdate, LinkStatus, ListQuery, MembershipCreate, Page, ParentLinkCreate, ParentLinkDto, ProfileUpdate, PublishStatus, QuestionAuthorDto, QuestionBankCreate, QuestionBankDto, QuestionBankUpdate, QuestionCreate, QuestionSafeDto, QuestionType, QuestionUpdate, ResourceCreate, ResourceDto, ResourceType, ResourceUpdate, RosterEntryDto, SchoolAdministratorCreate, SchoolCreate, SchoolDto, SchoolMembershipDto, SchoolSummaryDto, SchoolUpdate, StorageHealthDto, UnitCreate, UnitDto, UnitUpdate, UserCreate, UserDto } from './foundation';
import type { Role } from './index';
import type { ActivityEventDto, ActivityQuery } from './foundation';
import type * as S from './support';
import type * as AI from './ai';
import type { AssessmentAuthorDetailDto, AssessmentCreate, AssessmentDetailDto, AssessmentDto, AssessmentQuery, AssessmentQuestionsUpdate, AssessmentUpdate, GradeSubmissionInput, ReleasedResultDto, SaveAnswersInput, SubmissionDto, SubmissionQuery } from './assessment';

/** Minimal typed API client shared by the web and mobile apps. */
export class WaslClient {
  constructor(
    private baseUrl: string,
    private getToken: () => string | null = () => null,
  ) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = this.getToken();
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        ...(typeof FormData !== 'undefined' && init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
    });
    const body = res.status === 204 ? undefined : await res.json();
    if (!res.ok) {
      throw Object.assign(new Error(body?.message ?? res.statusText), { status: res.status, body });
    }
    return body as T;
  }

  login(email: string, password: string) {
    return this.request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  }

  refresh(refreshToken: string) {
    return this.request<TokenPair>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });
  }

  me() {
    return this.request<MeDto>('/me');
  }

  logout(refreshToken: string) { return this.request<void>('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) }); }
  switchSchool(schoolId: string | null, role: Role) { return this.request<TokenPair>('/auth/switch-school', { method: 'POST', body: JSON.stringify({ schoolId, role }) }); }
  private query(query?: object) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) params.set(key, String(value));
    const encoded = params.toString();
    return encoded ? '?' + encoded : '';
  }
  health(readiness = false) { return this.request<StorageHealthDto>(readiness ? '/health/ready' : '/health'); }
  schools(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order' | 'active'>) { return this.request<Page<SchoolSummaryDto>>('/admin/schools' + this.query(query)); }
  school(id: string) { return this.request<SchoolSummaryDto>('/admin/schools/' + encodeURIComponent(id)); }
  createSchool(input: SchoolCreate) { return this.request<SchoolDto>('/admin/schools', { method: 'POST', body: JSON.stringify(input) }); }
  provisionSchoolAdministrator(id: string, input: SchoolAdministratorCreate) { return this.request<{ user: UserDto; membership: SchoolMembershipDto }>("/admin/schools/" + encodeURIComponent(id) + "/administrator", { method: "POST", body: JSON.stringify(input) }); }
  activity(query?: ActivityQuery) { return this.request<Page<ActivityEventDto>>('/admin/activity' + this.query(query)); }
  aiStatus() { return this.request<AI.AiStatusDto>('/ai/status'); }
  askTutor(input: AI.TutorAsk) { return this.request<AI.TutorAnswerDto>('/ai/tutor/ask', { method: 'POST', body: JSON.stringify(input) }); }
  aiDraftQuestions(input: AI.AiQuestionsRequest) { return this.request<AI.AiQuestionsDto>('/ai/teacher/questions', { method: 'POST', body: JSON.stringify(input) }); }
  aiSummary(input: AI.AiSummaryRequest) { return this.request<AI.AiSummaryDto>('/ai/teacher/summary', { method: 'POST', body: JSON.stringify(input) }); }
  aiRubric(input: AI.AiRubricRequest) { return this.request<AI.AiRubricDto>('/ai/teacher/rubric', { method: 'POST', body: JSON.stringify(input) }); }
  updateSchool(id: string, input: SchoolUpdate) { return this.request<SchoolDto>('/admin/schools/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  users(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order' | 'active' | 'role'>) { return this.request<Page<UserDto>>('/users' + this.query(query)); }
  user(id: string) { return this.request<UserDto>('/users/' + encodeURIComponent(id)); }
  createUser(input: UserCreate) { return this.request<{ user: UserDto; membership: SchoolMembershipDto }>('/users', { method: 'POST', body: JSON.stringify(input) }); }
  updateProfile(input: ProfileUpdate) { return this.request<UserDto>('/me/profile', { method: 'PATCH', body: JSON.stringify(input) }); }
  memberships(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order' | 'active' | 'role'>) { return this.request<Page<SchoolMembershipDto>>('/memberships' + this.query(query)); }
  membership(id: string) { return this.request<SchoolMembershipDto>('/memberships/' + encodeURIComponent(id)); }
  addMembership(input: MembershipCreate) { return this.request<SchoolMembershipDto>('/memberships', { method: 'POST', body: JSON.stringify(input) }); }
  setMembershipActive(id: string, active: boolean) { return this.request<SchoolMembershipDto>('/memberships/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ active }) }); }
  academicList<K extends AcademicKind>(kind: K, query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order' | 'sectionId' | 'academicYearId'> & { status?: AcademicDtoMap['enrollments']['status'] }) { return this.request<Page<AcademicDtoMap[K]>>('/' + ACADEMIC_PATHS[kind] + this.query(query)); }
  academicDetail<K extends AcademicKind>(kind: K, id: string) { return this.request<AcademicDtoMap[K]>('/' + ACADEMIC_PATHS[kind] + '/' + encodeURIComponent(id)); }
  createAcademic<K extends AcademicKind>(kind: K, input: AcademicCreate<K>) { return this.request<AcademicDtoMap[K]>('/' + ACADEMIC_PATHS[kind], { method: 'POST', body: JSON.stringify(input) }); }
  updateAcademic<K extends AcademicKind>(kind: K, id: string, input: AcademicUpdate<K>) { return this.request<AcademicDtoMap[K]>('/' + ACADEMIC_PATHS[kind] + '/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  units(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'> & { sectionSubjectId?: string }) { return this.request<Page<UnitDto>>('/units' + this.query(query)); }
  unit(id: string) { return this.request<UnitDto>('/units/' + encodeURIComponent(id)); }
  createUnit(input: UnitCreate) { return this.request<UnitDto>('/units', { method: 'POST', body: JSON.stringify(input) }); }
  updateUnit(id: string, input: UnitUpdate) { return this.request<UnitDto>('/units/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  lessons(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'> & { unitId?: string; status?: PublishStatus }) { return this.request<Page<LessonDto>>('/lessons' + this.query(query)); }
  lesson(id: string) { return this.request<LessonDto>('/lessons/' + encodeURIComponent(id)); }
  createLesson(input: LessonCreate) { return this.request<LessonDto>('/lessons', { method: 'POST', body: JSON.stringify(input) }); }
  updateLesson(id: string, input: LessonUpdate) { return this.request<LessonDto>('/lessons/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  resources(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'> & { lessonId?: string; type?: ResourceType }) { return this.request<Page<ResourceDto>>('/resources' + this.query(query)); }
  resource(id: string) { return this.request<ResourceDto>('/resources/' + encodeURIComponent(id)); }
  createResource(input: ResourceCreate) { return this.request<ResourceDto>('/resources', { method: 'POST', body: JSON.stringify(input) }); }
  updateResource(id: string, input: ResourceUpdate) { return this.request<ResourceDto>('/resources/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  questionBanks(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'> & { subjectId?: string; ownerId?: string }) { return this.request<Page<QuestionBankDto>>('/question-banks' + this.query(query)); }
  questionBank(id: string) { return this.request<QuestionBankDto>('/question-banks/' + encodeURIComponent(id)); }
  createQuestionBank(input: QuestionBankCreate) { return this.request<QuestionBankDto>('/question-banks', { method: 'POST', body: JSON.stringify(input) }); }
  updateQuestionBank(id: string, input: QuestionBankUpdate) { return this.request<QuestionBankDto>('/question-banks/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  questions(bankId: string, query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'> & { type?: QuestionType }) { return this.request<Page<QuestionAuthorDto>>('/question-banks/' + encodeURIComponent(bankId) + '/questions' + this.query(query)); }
  question(id: string) { return this.request<QuestionAuthorDto>('/questions/' + encodeURIComponent(id)); }
  createQuestion(bankId: string, input: QuestionCreate) { return this.request<QuestionAuthorDto>('/question-banks/' + encodeURIComponent(bankId) + '/questions', { method: 'POST', body: JSON.stringify(input) }); }
  updateQuestion(id: string, input: QuestionUpdate) { return this.request<QuestionAuthorDto>('/questions/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  studentQuestions(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'> & { questionBankId?: string; type?: QuestionType }) { return this.request<Page<QuestionSafeDto>>('/student/questions' + this.query(query)); }
  studentQuestion(id: string) { return this.request<QuestionSafeDto>('/student/questions/' + encodeURIComponent(id)); }
  assessments(query?: AssessmentQuery) { return this.request<Page<AssessmentDto>>('/assessments' + this.query(query)); }
  assessment(id: string) { return this.request<AssessmentDetailDto | AssessmentAuthorDetailDto>('/assessments/' + encodeURIComponent(id)); }
  createAssessment(input: AssessmentCreate) { return this.request<AssessmentAuthorDetailDto>('/assessments', { method: 'POST', body: JSON.stringify(input) }); }
  updateAssessment(id: string, input: AssessmentUpdate) { return this.request<AssessmentAuthorDetailDto>('/assessments/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  replaceAssessmentQuestions(id: string, input: AssessmentQuestionsUpdate) { return this.request<AssessmentAuthorDetailDto>('/assessments/' + encodeURIComponent(id) + '/questions', { method: 'PUT', body: JSON.stringify(input) }); }
  publishAssessment(id: string) { return this.assessmentAction(id, 'publish'); }
  unpublishAssessment(id: string) { return this.assessmentAction(id, 'unpublish'); }
  closeAssessment(id: string) { return this.assessmentAction(id, 'close'); }
  startAssessmentGrading(id: string) { return this.assessmentAction(id, 'start-grading'); }
  releaseAssessmentResults(id: string) { return this.assessmentAction(id, 'release'); }
  archiveAssessment(id: string) { return this.assessmentAction(id, 'archive'); }
  private assessmentAction(id: string, action: 'publish' | 'unpublish' | 'close' | 'start-grading' | 'release' | 'archive') { return this.request<AssessmentAuthorDetailDto>('/assessments/' + encodeURIComponent(id) + '/' + action, { method: 'POST' }); }
  assessmentSubmissions(id: string, query?: SubmissionQuery) { return this.request<Page<SubmissionDto>>('/assessments/' + encodeURIComponent(id) + '/submissions' + this.query(query)); }
  ownAssessmentSubmission(id: string) { return this.request<SubmissionDto>('/assessments/' + encodeURIComponent(id) + '/submission'); }
  saveAssessmentAnswers(id: string, input: SaveAnswersInput) { return this.request<SubmissionDto>('/assessments/' + encodeURIComponent(id) + '/submission', { method: 'PUT', body: JSON.stringify(input) }); }
  submitAssessment(id: string, input: SaveAnswersInput) { return this.request<SubmissionDto>('/assessments/' + encodeURIComponent(id) + '/submit', { method: 'POST', body: JSON.stringify(input) }); }
  submission(id: string) { return this.request<SubmissionDto>('/submissions/' + encodeURIComponent(id)); }
  gradeSubmission(id: string, input: GradeSubmissionInput) { return this.request<SubmissionDto>('/submissions/' + encodeURIComponent(id) + '/grade', { method: 'POST', body: JSON.stringify(input) }); }
  myTasks(query?: AssessmentQuery) { return this.request<Page<AssessmentDto>>('/me/tasks' + this.query(query)); }
  myGrades(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'>) { return this.request<Page<ReleasedResultDto>>('/me/grades' + this.query(query)); }
  childGrades(studentId: string, query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'> & { schoolId?: string }) { return this.request<Page<ReleasedResultDto>>('/parent/children/' + encodeURIComponent(studentId) + '/grades' + this.query(query)); }
  uploadFile(form: FormData) { return this.request<FileDto>('/files', { method: 'POST', body: form }); }
  resolveFile(storageKey: string, child?: ParentFileContext) { return this.request<FileDto>('/files/resolve' + this.query({ storageKey, ...child })); }
  childLearning(studentId: string, schoolId?: string) { return this.request<import('./communication').ParentLearningDto>('/parent/children/' + encodeURIComponent(studentId) + '/learning' + this.query({ schoolId })); }
  childAssessment(studentId: string, id: string, schoolId?: string) { return this.request<AssessmentDetailDto>('/parent/children/' + encodeURIComponent(studentId) + '/assessments/' + encodeURIComponent(id) + this.query({ schoolId })); }
  file(id: string, child?: ParentFileContext) { return this.request<FileDto>('/files/' + encodeURIComponent(id) + this.query(child)); }
  async downloadFile(id: string, child?: ParentFileContext): Promise<Blob> {
    const token = this.getToken();
    const response = await fetch(this.baseUrl + '/files/' + encodeURIComponent(id) + '/content' + this.query(child), { headers: token ? { Authorization: 'Bearer ' + token } : {} });
    if (!response.ok) { const body = await response.json(); throw Object.assign(new Error(body?.message ?? response.statusText), { status: response.status, body }); }
    return response.blob();
  }
  announcements(query?: AnnouncementQuery) { return this.request<Page<AnnouncementDto>>('/announcements' + this.query(query)); }
  announcement(id: string) { return this.request<AnnouncementDto>('/announcements/' + encodeURIComponent(id)); }
  createAnnouncement(input: AnnouncementCreate) { return this.request<AnnouncementDto>('/announcements', { method: 'POST', body: JSON.stringify(input) }); }
  updateAnnouncement(id: string, input: AnnouncementUpdate) { return this.request<AnnouncementDto>('/announcements/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  publishAnnouncement(id: string) { return this.request<AnnouncementDto>('/announcements/' + encodeURIComponent(id) + '/publish', { method: 'POST' }); }
  archiveAnnouncement(id: string) { return this.request<AnnouncementDto>('/announcements/' + encodeURIComponent(id) + '/archive', { method: 'POST' }); }
  notifications(query?: NotificationQuery) { return this.request<Page<NotificationDto>>('/notifications' + this.query(query)); }
  notification(id: string) { return this.request<NotificationDto>('/notifications/' + encodeURIComponent(id)); }
  unreadNotificationCount() { return this.request<{ count: number }>('/notifications/unread-count'); }
  readNotification(id: string) { return this.request<NotificationDto>('/notifications/' + encodeURIComponent(id) + '/read', { method: 'PATCH' }); }
  readAllNotifications() { return this.request<{ count: number }>('/notifications/read-all', { method: 'POST' }); }
  teacherClasses(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'>) { return this.request<Page<ClassDto>>('/teacher/classes' + this.query(query)); }
  teacherRoster(assignmentId: string, query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'>) { return this.request<Page<RosterEntryDto>>('/teacher/classes/' + encodeURIComponent(assignmentId) + '/roster' + this.query(query)); }
  roster(assignmentId: string, query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'>) { return this.request<Page<RosterEntryDto>>('/section-subjects/' + encodeURIComponent(assignmentId) + '/roster' + this.query(query)); }
  classes(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'>) { return this.request<Page<ClassDto>>('/me/classes' + this.query(query)); }
  mySubjects(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'>) { return this.request<Page<AcademicDtoMap['subjects']>>('/me/subjects' + this.query(query)); }
  schoolOverview() { return this.request<AcademicOverviewDto>('/school/academic-overview'); }
  parentLinks(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'> & { status?: LinkStatus }) { return this.request<Page<ParentLinkDto>>('/parent-links' + this.query(query)); }
  parentLink(id: string) { return this.request<ParentLinkDto>('/parent-links/' + encodeURIComponent(id)); }
  createParentLink(input: ParentLinkCreate) { return this.request<ParentLinkDto>('/parent-links', { method: 'POST', body: JSON.stringify(input) }); }
  setParentLinkStatus(id: string, status: LinkStatus) { return this.request<ParentLinkDto>('/parent-links/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ status }) }); }
  children(query?: Pick<ListQuery, 'page' | 'limit' | 'search' | 'sort' | 'order'>) { return this.request<Page<ChildDto>>('/parent/children' + this.query(query)); }
  childOverview(studentId: string, schoolId?: string) { return this.request<AcademicOverviewDto>('/parent/children/' + encodeURIComponent(studentId) + '/overview' + this.query({ schoolId })); }

  // ---------- Timetable ----------
  timetable(query?: { sectionSubjectId?: string }) { return this.request<S.TimetableEntryDto[]>('/timetable' + this.query(query)); }
  createTimetableSlot(input: S.TimetableSlotCreate) { return this.request<S.TimetableSlotDto>('/timetable', { method: 'POST', body: JSON.stringify(input) }); }
  updateTimetableSlot(id: string, input: S.TimetableSlotUpdate) { return this.request<S.TimetableSlotDto>('/timetable/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  deleteTimetableSlot(id: string) { return this.request<void>('/timetable/' + encodeURIComponent(id), { method: 'DELETE' }); }
  childTimetable(studentId: string, schoolId?: string) { return this.request<S.TimetableEntryDto[]>(this.child(studentId, 'timetable', schoolId)); }
  // ---------- Discussions ----------
  discussions(query?: S.DiscussionQuery) { return this.request<Page<S.DiscussionDto>>('/discussions' + this.query(query)); }
  discussion(id: string) { return this.request<S.DiscussionDetailDto>('/discussions/' + encodeURIComponent(id)); }
  createDiscussion(input: S.DiscussionCreate) { return this.request<S.DiscussionDto>('/discussions', { method: 'POST', body: JSON.stringify(input) }); }
  replyToDiscussion(id: string, body: string) { return this.request<S.DiscussionPostDto>('/discussions/' + encodeURIComponent(id) + '/posts', { method: 'POST', body: JSON.stringify({ body }) }); }
  lockDiscussion(id: string, locked: boolean) { return this.request<S.DiscussionDto>('/discussions/' + encodeURIComponent(id) + '/lock', { method: 'POST', body: JSON.stringify({ locked }) }); }
  // ---------- Devices and import ----------
  registerDevice(input: S.DeviceRegister) { return this.request<S.DeviceDto>('/devices', { method: 'POST', body: JSON.stringify(input) }); }
  unregisterDevice(token: string) { return this.request<{ count: number }>('/devices/unregister', { method: 'POST', body: JSON.stringify({ token }) }); }
  importUsers(input: S.UserImportInput) { return this.request<S.UserImportResult>('/users/import', { method: 'POST', body: JSON.stringify(input) }); }
  // ---------- Attendance and progress ----------
  attendanceSheet(sectionSubjectId: string, date: string) { return this.request<S.AttendanceSheetDto>('/attendance' + this.query({ sectionSubjectId, date })); }
  saveAttendance(input: S.AttendanceSave) { return this.request<S.AttendanceSheetDto>('/attendance', { method: 'PUT', body: JSON.stringify(input) }); }
  myAttendance() { return this.request<S.AttendanceSummaryDto>('/me/attendance'); }
  childAttendance(studentId: string, schoolId?: string) { return this.request<S.AttendanceSummaryDto>(this.child(studentId, 'attendance', schoolId)); }
  saveLessonProgress(lessonId: string, progress: number) { return this.request<S.LessonProgressDto>('/lessons/' + encodeURIComponent(lessonId) + '/progress', { method: 'PUT', body: JSON.stringify({ progress }) }); }
  myProgress() { return this.request<S.LessonProgressDto[]>('/me/progress'); }
  classProgress(assignmentId: string) { return this.request<S.ClassProgressDto>('/teacher/classes/' + encodeURIComponent(assignmentId) + '/progress'); }
  // ---------- Skills and paths ----------
  skills(query?: { subjectId?: string }) { return this.request<S.SkillDto[]>('/skills' + this.query(query)); }
  createSkill(input: S.SkillCreate) { return this.request<S.SkillDto>('/skills', { method: 'POST', body: JSON.stringify(input) }); }
  updateSkill(id: string, input: S.SkillUpdate) { return this.request<S.SkillDto>('/skills/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  questionSkills(questionId: string) { return this.request<S.QuestionSkillsDto>('/questions/' + encodeURIComponent(questionId) + '/skills'); }
  setQuestionSkills(questionId: string, skillIds: string[]) { return this.request<S.QuestionSkillsDto>('/questions/' + encodeURIComponent(questionId) + '/skills', { method: 'PUT', body: JSON.stringify({ skillIds }) }); }
  mySkillMap() { return this.request<S.SkillMapDto>('/me/skills'); }
  childSkillMap(studentId: string, schoolId?: string) { return this.request<S.SkillMapDto>(this.child(studentId, 'skills', schoolId)); }
  classSkillMap(assignmentId: string) { return this.request<S.ClassSkillMapDto>('/teacher/classes/' + encodeURIComponent(assignmentId) + '/skills'); }
  pathRules(query?: { sectionSubjectId?: string }) { return this.request<S.PathRuleDto[]>('/path-rules' + this.query(query)); }
  createPathRule(input: S.PathRuleCreate) { return this.request<S.PathRuleDto>('/path-rules', { method: 'POST', body: JSON.stringify(input) }); }
  updatePathRule(id: string, input: S.PathRuleUpdate) { return this.request<S.PathRuleDto>('/path-rules/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  myLearningPath() { return this.request<S.LearningPathDto>('/me/learning-path'); }
  childLearningPath(studentId: string, schoolId?: string) { return this.request<S.LearningPathDto>(this.child(studentId, 'learning-path', schoolId)); }
  // ---------- Catch-up plans ----------
  catchUpPlans(query?: S.CatchUpQuery) { return this.request<S.CatchUpPlanDto[]>('/catch-up-plans' + this.query(query)); }
  previewCatchUpPlan(input: S.CatchUpPlanCreate) { return this.request<S.CatchUpPreviewDto>('/catch-up-plans/preview', { method: 'POST', body: JSON.stringify(input) }); }
  createCatchUpPlan(input: S.CatchUpPlanCreate) { return this.request<S.CatchUpPlanDto>('/catch-up-plans', { method: 'POST', body: JSON.stringify(input) }); }
  setCatchUpPlanStatus(id: string, status: S.CatchUpStatus) { return this.request<S.CatchUpPlanDto>('/catch-up-plans/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ status }) }); }
  markCatchUpItem(planId: string, itemId: string, done: boolean) { return this.request<S.CatchUpPlanDto>('/catch-up-plans/' + encodeURIComponent(planId) + '/items/' + encodeURIComponent(itemId), { method: 'PATCH', body: JSON.stringify({ done }) }); }
  myCatchUpPlans() { return this.request<S.CatchUpPlanDto[]>('/me/catch-up-plans'); }
  childCatchUpPlans(studentId: string, schoolId?: string) { return this.request<S.CatchUpPlanDto[]>(this.child(studentId, 'catch-up-plans', schoolId)); }
  // ---------- Support alerts ----------
  supportAlerts(query?: S.SupportAlertQuery) { return this.request<S.SupportAlertDto[]>('/support-alerts' + this.query(query)); }
  scanSupportAlerts(sectionSubjectId?: string) { return this.request<S.AlertScanResult>('/support-alerts/scan', { method: 'POST', body: JSON.stringify({ sectionSubjectId }) }); }
  setSupportAlertStatus(id: string, status: S.AlertStatus) { return this.request<S.SupportAlertDto>('/support-alerts/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ status }) }); }
  interventions(query?: S.InterventionQuery) { return this.request<S.InterventionDto[]>('/interventions' + this.query(query)); }
  createIntervention(input: S.InterventionCreate) { return this.request<S.InterventionDto>('/interventions', { method: 'POST', body: JSON.stringify(input) }); }
  updateIntervention(id: string, input: S.InterventionUpdate) { return this.request<S.InterventionDto>('/interventions/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(input) }); }
  scheduleCheck(sectionSubjectId: string, date: string) { return this.request<S.ScheduleCheckDto>('/schedule-check' + this.query({ sectionSubjectId, date })); }
  private child(studentId: string, area: string, schoolId?: string) { return '/parent/children/' + encodeURIComponent(studentId) + '/' + area + this.query({ schoolId }); }
}
