
import { commonMessages, formatSchoolNumber, GRADE_LEVEL_VALIDATION_MESSAGE, type Locale, type Page } from '@wasl/shared';
import { catalog, word, type Field, type Row } from '@/lib/connected/catalog';
import { all, api } from '@/lib/connected/http';

export const roles = { teachers: 'TEACHER', students: 'STUDENT', parents: 'PARENT' } as const;
export const isDirectory = (key: string): key is keyof typeof roles => Object.hasOwn(roles, key);
export const resource = (key: string) => catalog[isDirectory(key) ? 'users' : key];
export const root = '/school';
export const href = (key: string, suffix = '', params?: URLSearchParams) =>
  root + '/' + key + suffix + (params?.size ? '?' + params.toString() : '');
const legacy = new Set(['units','lessons','resources','banks','questions','assessments','tasks','submissions','gradebook','results','children','schools']);
export const isLegacy = (key?: string) => !!key && legacy.has(key);
export const groups = [
  { label: 'overview', items: ['dashboard'] },
  { label: 'studentAffairs', items: ['students','enrollments','parents','links'] },
  { label: 'teacherAffairs', items: ['teachers','assignments'] },
  { label: 'academics', items: ['years','semesters','grades','sections','subjects','timetable'] },
  { label: 'learningSupport', items: ['attendance','skills','alerts'] },
  { label: 'communication', items: ['discussions','announcements','notifications'] },
  { label: 'accountManagement', items: ['memberships','import'] },
  { label: 'personalAccount', items: ['profile'] },
] as const;

const copy: Record<string, readonly [string, string]> = {
  ...commonMessages,
  dashboard: ['Overview','نظرة عامة'], overview: ['Overview','نظرة عامة'],
  studentAffairs: ['Student affairs','شؤون الطلبة'], teacherAffairs: ['Teacher affairs','شؤون المعلّمين'],
  accountManagement: ['Account management','إدارة الحسابات'], personalAccount: ['Personal account','الحساب الشخصي'],
  communication: ['Communication','التواصل'], academics: ['Academic organization','التنظيم الدراسي'],
  students: ['Students','الطلبة'], teachers: ['Teachers','المعلّمون'], parents: ['Parents','أولياء الأمور'],
  users: ['Accounts','الحسابات'], memberships: ['School access','صلاحيات الوصول'],
  assignments: ['Teaching assignments','إسناد التدريس'], enrollments: ['Student enrollment','تسجيل الطلبة'],
  links: ['Parent–student links','ربط أولياء الأمور بالطلبة'], profile: ['My account','حسابي'],
  skills: ['Skills','المهارات'], discussions: ['Discussions','النقاشات'],
  brand: ['Wasl','وصل'], roleName: ['School administrator','مدير المدرسة'],
  navigation: ['School navigation','التنقّل في المدرسة'], openMenu: ['Open navigation','فتح قائمة التنقّل'],
  skip: ['Skip to content','تخطّي إلى المحتوى'], breadcrumbs: ['Breadcrumbs','مسار الصفحة'],
  logout: ['Sign out','تسجيل الخروج'], login: ['Sign in','تسجيل الدخول'], workspace: ['Workspace','مساحة العمل'],
  switch: ['Switch workspace','تبديل مساحة العمل'], language: ['Interface language','لغة الواجهة'],
  wrongRole: ['Select a school administrator workspace to manage a school.','اختر مساحة إدارة مدرسة للمتابعة.'],
  home: ['Go to my workspace','انتقل إلى مساحة عملي'], back: ['Back','رجوع'], view: ['View','عرض'],
  edit: ['Edit','تعديل'], new: ['Add','إضافة'], roster: ['Student roster','قائمة طلبة الشعبة'],
  actions: ['Actions','الإجراءات'], search: ['Search','بحث'], searchHint: ['Search this list','ابحث في القائمة'],
  apply: ['Apply filters','تطبيق عوامل التصفية'], clear: ['Clear filters','مسح عوامل التصفية'],
  empty: ['There are no records yet.','لا توجد سجلات بعد.'], noMatches: ['No results match your filters.','لا توجد نتائج مطابقة لعوامل التصفية.'],
  all: ['All','الكل'], choose: ['Select an option','اختر من القائمة'], pagination: ['Result pages','صفحات النتائج'],
  previous: ['Previous','السابق'], next: ['Next','التالي'], details: ['Record information','بيانات السجل'],
  required: ['Required','مطلوب'], optional: ['Optional','اختياري'], missing: ['Not specified','غير محدّد'],
  saved: ['Changes saved.','تم الحفظ.'], savedCreate: ['Record created.','تمت إضافة السجل.'],
  grant: ['Grant school access','منح صلاحية الوصول للمدرسة'],
  grantHelp: ['Use this for a person who already has a Wasl account.','استخدم هذا الخيار لمن لديه حساب على وصل.'],
  createAccountHelp: ['Create an account for a person who does not yet use Wasl.','أنشئ حسابًا لمن ليس لديه حساب على وصل.'],
  membershipStatus: ['School access status','حالة الوصول إلى المدرسة'], accountStatus: ['Global account status','حالة الحساب العامة'],
  accessActive: ['Access enabled','الوصول مفعّل'], accessInactive: ['Access disabled','الوصول معطّل'],
  enable: ['Enable access','تفعيل الوصول'], disable: ['Disable access','تعطيل الوصول'],
  enableHelp: ['This person will regain access to this school in the selected role.','سيتمكّن هذا الشخص من دخول هذه المدرسة بالدور المحدّد.'],
  disableHelp: ['This person will lose access to this school in the selected role. Their account stays available elsewhere.','سيفقد هذا الشخص الوصول إلى هذه المدرسة بالدور المحدّد، ويبقى حسابه متاحًا في المساحات الأخرى.'],
  archive: ['Archive','أرشفة'], restore: ['Restore','استعادة'],
  archiveYear: ['New semesters, sections, teaching assignments, and active enrollments cannot be added to an archived year. Existing records remain available.','بعد أرشفة السنة، يتوقّف إنشاء الفصول والشُعب وإسنادات التدريس والتسجيلات النشطة فيها، وتبقى سجلاتها متاحة.'],
  restoreYear: ['You can add records to this academic year again.','يمكنك إضافة سجلات إلى هذه السنة الدراسية من جديد.'],
  verify: ['Verify link','توثيق العلاقة'], reject: ['Reject request','رفض الطلب'], revoke: ['Revoke access','إلغاء الوصول'],
  verifyHelp: ['The parent will gain access to the student’s permitted school information.','سيتمكّن ولي الأمر من الاطّلاع على بيانات الطالب المسموح بعرضها.'],
  rejectHelp: ['The pending request will be rejected and access will remain disabled.','سيُرفض الطلب المعلّق، ولن يُمنح ولي الأمر حق الوصول.'],
  revokeHelp: ['The parent will lose access to the student’s information through this link.','سيفقد ولي الأمر حق الاطّلاع على بيانات الطالب من خلال هذه العلاقة.'],
  ACTIVE: ['Enrolled','مسجّل'], TRANSFERRED: ['Transferred','منتقل'], GRADUATED: ['Graduated','متخرّج'], WITHDRAWN: ['Withdrawn','منسحب'],
  PENDING: ['Pending verification','بانتظار التوثيق'], VERIFIED: ['Verified','موثّقة'], REJECTED: ['Access denied','الوصول غير متاح'],
  DRAFT: ['Draft','مسودّة'], PUBLISHED: ['Published','منشور'], ARCHIVED: ['Archived','مؤرشف'],
  archived: ['Archive status','حالة الأرشفة'], openYear: ['Open','مفتوحة'], closedYear: ['Archived','مؤرشفة'],
  audience: ['Audience','الجمهور'], wholeSchool: ['Everyone at the school','جميع أفراد المدرسة'],
  audienceHelp: ['A section audience receives the announcement through the selected teaching assignment.','عند اختيار شعبة، يُوجَّه الإعلان إلى جمهور إسناد التدريس المحدّد.'],
  publish: ['Publish','نشر'], publishHelp: ['The announcement will be visible to its audience and notifications will be sent where applicable.','سيظهر الإعلان للجمهور المحدّد، وسيُرسل إشعار إلى المستخدمين المعنيين.'],
  archiveAnnouncement: ['The announcement will be removed from its audience’s published announcements.','سيُزال الإعلان من قائمة الإعلانات المنشورة لدى جمهوره.'],
  body: ['Announcement content','نص الإعلان'], level: ['Grade level','ترتيب الصف'], levelHelp: ['Enter a whole number from 0 to 2147483647, for example 7. Zero is allowed; negative numbers are not.','أدخل عددًا صحيحًا من 0 إلى 2147483647، مثل 7. يُسمح بالصفر ولا يُسمح بالأعداد السالبة.'],
  dateHelp: ['Use Gregorian dates. The start date must come before or equal the end date.','استخدم التواريخ الميلادية. يجب ألّا يتجاوز تاريخ البداية تاريخ النهاية.'],
  semesterDates: ['Both dates must fall within the selected academic year.','يجب أن يقع التاريخان ضمن السنة الدراسية المحدّدة.'],
  startAfterEnd: ['Enter an end date on or after the start date.','أدخل تاريخ انتهاء يوافق تاريخ البداية أو يليه.'],
  password: ['Initial password','كلمة المرور الأولية'], passwordHelp: ['Use at least 12 characters. A long, unique password is best.','استخدم ١٢ حرفًا على الأقل، واختر كلمة مرور طويلة وفريدة.'],
  passwordError: ['Use at least 12 characters. If the password contains many non-Latin characters, shorten it.','استخدم ١٢ حرفًا على الأقل. إذا كانت الكلمة طويلة وتحتوي على حروف غير لاتينية كثيرة، فاختصرها.'],
  emailError: ['Enter a valid email address.','أدخل بريدًا إلكترونيًا صالحًا.'],
  lengthError: ['This value is too long.','القيمة المدخلة طويلة جدًا.'],
  teacherNone: ['No teacher assigned','لم يُسند إلى معلّم'],
  transferHelp: ['To move a student, update the old enrollment and create an enrollment in the destination section. These are separate operations.','لنقل طالب، حدّث التسجيل السابق ثم أنشئ تسجيلًا في الشعبة الجديدة. الإجراءان منفصلان.'],
  dateConflict: ['The dates must include every existing semester.','يجب أن تشمل تواريخ السنة جميع فصولها الدراسية المسجّلة.'],
  yearArchived: ['Choose a section or academic year that is open.','اختر شعبة أو سنة دراسية مفتوحة.'],
  duplicateIdentity: ['An account already uses this email. Grant school access to that account instead.','يوجد حساب بهذا البريد. امنح الحساب الحالي صلاحية الوصول إلى المدرسة.'],
  linkedConflict: ['An equivalent record already exists, or this change conflicts with a related record. Check the current records.','يوجد سجل مماثل، أو يتعارض التغيير مع سجل مرتبط. راجع السجلات الحالية.'],
  read: ['Read','مقروءة'], unread: ['Unread','غير مقروءة'], readState: ['Read status','حالة القراءة'],
  markRead: ['Mark as read','وضع علامة مقروءة'], markAll: ['Mark all as read','وضع علامة مقروءة على الكل'],
  notification: ['Notification','الإشعار'], target: ['Open announcement','فتح الإعلان'],
  unreadCount: ['Unread notifications','الإشعارات غير المقروءة'], received: ['Received','وقت الاستلام'],
  recent: ['Published announcements','الإعلانات المنشورة'], checklist: ['Academic setup','تهيئة العام الدراسي'],
  quick: ['Quick actions','إجراءات سريعة'], sectionsOverview: ['Teaching assignments','إسنادات التدريس'],
  quick_students: ['Add student','إضافة طالب'], quick_assignments: ['Add teaching assignment','إضافة إسناد تدريس'],
  quick_announcements: ['Create announcement','إنشاء إعلان'],
  confirmEnrollment: ['Change enrollment status','تغيير حالة التسجيل'],
  confirmEnrollmentHelp: ['The enrollment status will change to','ستتغيّر حالة التسجيل إلى'],
  unsaved: ['Unsaved changes','تغييرات غير محفوظة'], unsavedHelp: ['Leaving now will discard your edits.','ستفقد تعديلاتك إذا غادرت الصفحة الآن.'],
  discard: ['Discard changes','تجاهل التغييرات'], platform: ['Platform','المنصّة'],
  globalActive: ['Account active','الحساب نشط'], globalInactive: ['Account inactive','الحساب غير نشط'],
  globalUnavailable: ['This account is inactive and cannot receive school access.','هذا الحساب غير نشط، ولا يمكن منحه صلاحية الوصول إلى المدرسة.'],
  enrollmentCount: ['Active enrollments','التسجيلات النشطة'], teacherCount: ['People with active teacher access','حسابات المعلّمين ذات الوصول المفعّل'],
  studentCount: ['People with active student access','حسابات الطلبة ذات الوصول المفعّل'],
  dashboardHelp: ['Review your school and continue academic setup.','تابع أعمال المدرسة وأكمل إعداد البنية الدراسية.'],
  setupDone: ['Set up','مُعدّ'], setupMissing: ['To set up','بانتظار الإعداد'],
  profileHelp: ['Update your name and the language used when you sign in on a new browser.','حدّث اسمك واللغة المستخدمة عند تسجيل الدخول من متصفّح جديد.'],
  switchHelp: ['Choose from the workspaces available to your account.','اختر إحدى مساحات العمل المتاحة لحسابك.'],
  contextPerson: ['Person','الشخص'], unavailableRelation: ['Unavailable record','سجل غير متاح'],
  year: ['Academic year','السنة الدراسية'], records: ['Related records','السجلات المرتبطة'],
};

export function translate(locale: Locale, key: string) {
  return copy[key]?.[locale === 'ar' ? 1 : 0] ?? word(key, locale === 'ar');
}
export function countSummary(locale: Locale, total: number, first: number, last: number) {
  const number = (n: number) => formatSchoolNumber(locale, n);
  if (locale === 'en') return total ? `${number(first)}–${number(last)} of ${number(total)} ${total === 1 ? 'result' : 'results'}` : 'No results';
  if (!total) return 'لا نتائج';
  if (total === 1) return 'نتيجة واحدة';
  if (total === 2 && first === 1 && last === 2) return 'نتيجتان';
  const unit = total >= 3 && total <= 10 ? 'نتائج' : 'نتيجة';
  return `عرض ${number(first)}–${number(last)} من ${number(total)} ${unit}`;
}

export const relationships: Record<string, string> = {
  userId: 'users', studentId: 'students', parentId: 'parents', teacherId: 'teachers',
  academicYearId: 'years', gradeId: 'grades', sectionId: 'sections', subjectId: 'subjects', sectionSubjectId: 'assignments',
};
export type Refs = Partial<Record<string, Map<string, Row>>>;
export async function references(keys: string[]): Promise<Refs> {
  return Object.fromEntries(await Promise.all([...new Set(keys)].map(async key => {
    const def = resource(key);
    const query = new URLSearchParams({ sort: 'id' });
    if (isDirectory(key)) query.set('role', roles[key]);
    const rows = await all<Row>(def.path + '?' + query);
    return [key, new Map(rows.map(row => [row.id, row]))];
  })));
}
export function referenceKeys(fields: string[]): string[] {
  const keys = fields.map(field => relationships[field]).filter(Boolean);
  if (keys.includes('assignments')) keys.push('subjects', 'sections');
  if (keys.includes('sections')) keys.push('years', 'grades');
  return keys;
}
export function label(row: Row, key: string, refs: Refs, locale: Locale): string {
  const t = (k: string) => translate(locale, k);
  const ref = (field: string) => {
    const source = relationships[field];
    const record = refs[source]?.get(String(row[field]));
    return record ? label(record, source, refs, locale) : t('unavailableRelation');
  };
  if (key === 'sections') return [ref('academicYearId'), ref('gradeId'), String(row.name ?? '' )].join(' · ');
  if (key === 'assignments') return [ref('sectionId'), ref('subjectId')].join(' · ');
  if (key === 'enrollments') return [ref('studentId'), ref('sectionId')].join(' · ');
  if (key === 'memberships') return [ref('userId'), t(String(row.role))].join(' · ');
  if (key === 'links') return [ref('parentId'), ref('studentId')].join(' · ');
  const preferred = locale === 'ar' ? row.nameAr || row.nameEn : row.nameEn || row.nameAr;
  const title = locale === 'ar' ? row.titleAr || row.title : row.title || row.titleAr;
  return String(row.fullName || preferred || row.name || title || t('unavailableRelation'));
}

export function listPage(key: string, params: URLSearchParams) {
  return api<Page<Row>>(resource(key).path + '?' + params);
}
export function academicFields(key: string): Field[] {
  const fields = resource(key).fields;
  return resource(key).key === 'users'
    ? [...fields, { key: 'preferredLanguage', ar: 'اللغة المفضّلة', en: 'Preferred language', options: ['ar','en'] }]
    : fields;
}
export function requestError(locale: Locale, error: unknown) {
  const { status, body } = (error ?? {}) as { status?: number; body?: { message?: unknown; details?: unknown } };
  const message = typeof body?.message === 'string' ? body.message : '';
  if (status === 400) {
    if (Array.isArray(body?.details) && body.details.includes(GRADE_LEVEL_VALIDATION_MESSAGE)) return translate(locale, 'gradeLevelInvalid');
    const attendanceKey = message === 'Attendance cannot be recorded for a future day' ? 'attendanceFuture'
      : message === 'Use a valid YYYY-MM-DD calendar date' ? 'calendarDateInvalid'
      : message === 'Each student can appear once' ? 'attendanceDuplicate'
      : Array.isArray(body?.details) && body.details.some(detail => typeof detail === 'string' && /^entries\.\d+\.note must be shorter than or equal to 500 characters$/.test(detail)) ? 'attendanceNoteLong'
      : undefined;
    if (attendanceKey) return translate(locale, attendanceKey);
  }
  const key = message.includes('Identity already exists') ? 'duplicateIdentity'
    : message.includes('The global user is inactive') ? 'globalUnavailable'
    : message.includes('outside this year') ? 'dateConflict'
    : message.includes('archived') ? 'yearArchived'
    : message.includes('Semester dates') ? 'semesterDates'
    : message.includes('72 UTF-8') ? 'passwordError'
    : ({400:'invalidInput',401:'sessionEnded',403:'accessDenied',404:'recordUnavailable',409:'linkedConflict',429:'tooManyRequests'} as Record<number,string>)[status ?? 0] ?? 'serviceUnavailable';
  return translate(locale, key);
}
