
import { ASSESSMENT_STATUSES, ASSESSMENT_TYPES, PUBLISH_STATUSES, QUESTION_TYPES, RESOURCE_TYPES, SCHOOL_TIME_ZONE, type ClassDto, type Locale } from '@wasl/shared';
import { catalog, type Row } from '@/lib/connected/catalog';
import { translate } from '@/components/school/model';

export const teacherAreas = ['dashboard','classes','timetable','units','lessons','resources','banks','questions','assessments','submissions','gradebook','attendance','skills','paths','catchup','alerts','discussions','announcements','notifications','ai','profile'] as const;
export type Area = typeof teacherAreas[number];
export const pageSize = 15;
export const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const path = (area: Area, id?: string, extra?: string, params?: URLSearchParams) =>
  '/teacher/' + area + (id ? '/' + id : '') + (extra ? '/' + extra : '') + (params?.size ? '?' + params.toString() : '');
export const definition = (area: Area) => catalog[area];
export const toRow = (value: object) => value as Row;
export type Refs = Record<string, Row[]>;

export function destination(area: Area, id: string, back?: string, edit = false) {
  return path(area, id, edit ? 'edit' : undefined, back ? new URLSearchParams({ from: back }) : undefined);
}
export function returnPath(value: string | null, area: Area) {
  if (!value || !/^\/teacher\/[a-z]+(?:\/[a-f0-9-]+)?(?:\?|$)/i.test(value) || /[\\\r\n]/.test(value)) return path(area);
  const url = new URL(value, 'https://local.invalid');
  const [, , key, id, extra] = url.pathname.split('/');
  return teacherAreas.includes(key as Area) && (!id || uuid.test(id)) && !extra ? url.pathname + url.search : path(area);
}

const words: Record<string, readonly [string, string]> = {
  navigation: ['Teacher navigation','التنقّل في مساحة المعلّم'],
  dashboard: ['Overview','نظرة عامة'],
  role: ['Teacher workspace','مساحة المعلّم'], classes: ['My classes','شُعبي الدراسية'],
  learning: ['Learning materials','المحتوى التعليمي'], assessmentGroup: ['Assessment and marking','التقييم والتصحيح'],
  gradebook: ['Grading','التصحيح'], pending: ['Submissions awaiting grading','التسليمات بانتظار التصحيح'],
  pendingAssessments: ['Assessments awaiting grading','التقييمات بانتظار التصحيح'],
  totalAssessments: ['Assignments and exams','الواجبات والامتحانات'],
  intro: ['Plan lessons, manage assessment and keep up with your classes.','أعدّ الدروس، وتابع شُعبك الدراسية، وأدِر التقييمات والتصحيح.'],
  classContext: ['Class and subject','الشعبة والمادة'], academicContext: ['Academic year and grade','السنة والصف الدراسي'],
  roster: ['Student roster','قائمة طلبة الشعبة'], notification: ['Notification','الإشعار'],
  noGrades: ['No final submissions to review yet.','لا توجد تسليمات نهائية للمراجعة بعد.'],
  assessment: ['Assessment','التقييم'], pointsTotal: ['Total marks','العلامة الكلّية'], questionCount: ['Questions','الأسئلة'],
  answer: ['Student answer','إجابة الطالب'], emptyAnswer: ['No answer submitted','لم تُرسل إجابة'],
  download: ['Download file','تنزيل الملف'], downloadAnswer: ['Download answer file','تنزيل ملف الإجابة'],
  openUrl: ['Open resource','فتح المصدر'], openAssessment: ['Open assessment','فتح التقييم'],
  gradeSave: ['Save grading','حفظ التصحيح'], questionScore: ['Question score','علامة السؤال'],
  feedbackStudent: ['Feedback for the student','ملاحظات للطالب'], score: ['Score','العلامة'],
  own: ['My bank','بنك أسئلتي'], shared: ['Available to read','متاح للاطّلاع'], ownership: ['Bank access','صلاحية بنك الأسئلة'],
  scheduledHelp: ['Enter times in Palestine time (Asia/Hebron). Leave blank to omit the time.','أدخل الوقت حسب توقيت فلسطين. اترك الحقل فارغًا إذا لم ترغب في تحديد الموعد.'],
  dateOrder: ['The deadline must be later than the opening time.','يجب أن يأتي موعد التسليم بعد موعد فتح التقييم.'],
  nonexistentTime: ['Choose a valid time in Palestine.','اختر وقتًا صالحًا حسب توقيت فلسطين.'],
  readOnly: ['This record is read-only in its current state.','هذا السجل متاح للاطّلاع فقط في حالته الحالية.'],
  draftRequired: ['Create a draft lesson before adding a resource.','أنشئ درسًا في حالة مسودّة قبل إضافة مصدر.'],
  contextRequired: ['Add the related record or select an available class before continuing.','أضف السجل المرتبط أو اختر شعبة متاحة قبل المتابعة.'],
  closeFirst: ['Close the assessment before grading.','أغلق التقييم قبل بدء التصحيح.'],
  releaseHelp: ['Grade every final submission before releasing results.','أكمل تصحيح جميع التسليمات النهائية قبل نشر النتائج.'],
  unpublish: ['Unpublish','إلغاء النشر'], closeAssessment: ['Close','إغلاق التقييم'],
  startGrading: ['Start grading','بدء التصحيح'], release: ['Release results','نشر النتائج'],
  actionHelp: ['Apply this change to the record shown below.','سيُطبّق هذا التغيير على السجل الموضّح أدناه.'],
  dismissDialog: ['Dismiss dialog','إغلاق نافذة التأكيد'],
  fileInvalid: ['Choose a supported file up to 10 MB.','اختر ملفًا مدعومًا لا يتجاوز حجمه ١٠ ميغابايت.'],
  httpsOnly: ['Enter a valid HTTPS link.','أدخل رابطًا صالحًا يبدأ بـ HTTPS.'],
  marksInvalid: ['Enter a mark within the indicated range.','أدخل علامة ضمن النطاق المحدّد.'],
  lessonPublishHelp: ['Students in this class will be able to view the lesson and its attached materials.','سيتمكّن طلبة الشعبة من عرض الدرس والمصادر المرفقة به.'],
  lessonArchiveHelp: ['The lesson and its materials will be removed from the published learning view.','سيُزال الدرس ومصادره من المحتوى المنشور للطلبة.'],
  assessmentPublishHelp: ['Students will be able to start when the opening time arrives. Published questions are locked.','سيتمكّن الطلبة من البدء عند حلول موعد الفتح. تُقفل الأسئلة بعد النشر.'],
  closeHelp: ['Students will no longer be able to submit. Final submissions remain available for grading.','لن يتمكّن الطلبة من التسليم بعد الإغلاق، وتبقى التسليمات النهائية متاحة للتصحيح.'],
  resultsHelp: ['The marks and feedback become visible to the students and their verified parents.','ستظهر العلامات والملاحظات للطلبة وأولياء أمورهم الموثّقين.'],
  archivedHelp: ['Keep a read-only record of the released assessment.','سيبقى التقييم المنشور محفوظًا للاطّلاع فقط.'],
  unpublishHelp: ['The assessment can return to draft only if no student has started it.','يمكن إعادة التقييم إلى مسودّة فقط إذا لم يبدأ أي طالب به.'],
  questionsSaved: ['Assessment questions saved.','تم حفظ أسئلة التقييم.'],
  saveQuestions: ['Save assessment questions','حفظ أسئلة التقييم'],
  noBank: ['There are no question banks available for this subject.','لا توجد بنوك أسئلة متاحة لهذه المادة.'],
  noQuestions: ['No questions in this selection.','لا توجد أسئلة في هذه القائمة.'],
  addQuestion: ['Add question','إضافة السؤال'], remove: ['Remove','إزالة'], selectQuestions: ['Select and order questions','اختيار الأسئلة وترتيبها'],
  up: ['Move up','تحريك إلى أعلى'], down: ['Move down','تحريك إلى أسفل'], correct: ['Correct','صحيح'],
  notificationsEmpty: ['You have no notifications matching this view.','لا توجد إشعارات مطابقة لهذا العرض.'],
  notificationTarget: ['Open related record','فتح السجل المرتبط'], noContext: ['Name unavailable','الاسم غير متاح'],
  filterAssessment: ['Choose an assessment to view submissions.','اختر تقييمًا لعرض التسليمات.'],
  unavailableAction: ['This action is unavailable in the current state.','هذا الإجراء غير متاح في الحالة الحالية.'],
  missingQuestions: ['Save at least one question before publishing.','احفظ سؤالًا واحدًا على الأقل قبل النشر.'],
  saveQuestionsFirst: ['Save the question selection before publishing.','احفظ اختيار الأسئلة قبل النشر.'],
  notificationSaved: ['Read status updated.','تم تحديث حالة القراءة.'],
  feedbackTooLong: ['Use at most 20,000 characters.','استخدم ٢٠٬٠٠٠ حرف كحدّ أقصى.'],
  archivedYear: ['This academic year is archived.','هذه السنة الدراسية مؤرشفة.'],
  upcoming: ['Open and scheduled assessments','التقييمات المفتوحة والمجدولة'],
  resultsReleasedAt: ['Results released on','وقت نشر النتائج'],
  attachedFile: ['Attached file','ملف مرفق'],
  file: ['Resource file','ملف المصدر'],
  acceptedAnswer: ['Accepted answer','الإجابة المقبولة'],
  questionOptions: ['Options and correct answer','الخيارات والإجابة الصحيحة'],
  optionError: ['Enter distinct, non-empty answers.','أدخل إجابات مختلفة وغير فارغة.'],
  option: ['Option','الخيار'], addOption: ['Add option','إضافة خيار'],
  true: ['True','صحيح'], false: ['False','خطأ'],
  yes: ['Yes','نعم'], no: ['No','لا'],
  studentSearch: ['Search students','البحث عن طالب'],
  offlineAllowed: ['Allow offline access','السماح بالوصول دون اتصال'],
  ai: ['AI tools','أدوات الذكاء الاصطناعي'], aiGroup: ['AI assistant','المساعد الذكي'],
};
export const copy = (locale: Locale, key: string) => words[key]?.[locale === 'ar' ? 1 : 0] ?? translate(locale,key);

const titles: Partial<Record<Area, [string,string,string,string]>> = {
  units: ['Add unit','إضافة وحدة','Edit unit','تعديل الوحدة'], lessons: ['Add lesson','إضافة درس','Edit lesson','تعديل الدرس'],
  resources: ['Add resource','إضافة مصدر تعليمي','Edit resource','تعديل المصدر'],
  banks: ['Create question bank','إنشاء بنك أسئلة','Edit question bank','تعديل بنك الأسئلة'],
  questions: ['Create question','إنشاء سؤال','Edit question','تعديل السؤال'],
  assessments: ['Create assessment','إنشاء تقييم','Edit assessment','تعديل التقييم'],
  announcements: ['Create announcement','إنشاء إعلان','Edit announcement','تعديل الإعلان'],
};
export const editorTitle = (area: Area, locale: Locale, edit = false) => titles[area]?.[(edit ? 2 : 0) + (locale === 'ar' ? 1 : 0)] ?? copy(locale,area);

export const classContext = (row: ClassDto) => [row.academicYear.name,row.grade.name,row.section.name].join(' · ');
export const subjectName = (value: { nameAr?: unknown; nameEn?: unknown }, locale: Locale) =>
  String(locale === 'ar' ? value.nameAr || value.nameEn : value.nameEn || value.nameAr);
export const classLabel = (row: ClassDto, locale: Locale) => [subjectName(row.subject,locale),classContext(row)].join(' · ');
export const asClass = (row: Row) => row.classInfo as ClassDto | undefined;
export function display(row: Row, locale: Locale) {
  return asClass(row) ? classLabel(asClass(row)!,locale) :
    String((locale === 'ar' && row.titleAr) || row.title || row.text || row.name || row.fullName ||
      (row.nameAr || row.nameEn ? subjectName({nameAr:row.nameAr,nameEn:row.nameEn},locale) : copy(locale,'noContext')));
}
export function referenceLabel(source:string, row:Row, refs:Refs, locale:Locale): string {
  const text = display(row,locale);
  const unit = source === 'units' ? row : source === 'lessons' ? related(refs,'units',row.unitId) : undefined;
  const assignment = unit && related(refs,'assignments',unit.sectionSubjectId);
  return assignment ? text + ' · ' + display(assignment,locale) : text;
}
export function related(refs: Refs, source: string, id: unknown) {
  return refs[source]?.find(row => row.id === id);
}
export const relationFields: Record<string,string> = {
  sectionSubjectId:'assignments', unitId:'units', lessonId:'lessons', subjectId:'subjects', questionBankId:'banks', assessmentId:'assessments', studentId:'students',
};
export type Filter = { key:string; label?:string; source?:string; values?:readonly string[] };
export const classFilter: Filter = { key:'sectionSubjectId', label:'classContext',source:'assignments' };
const status = (values:readonly string[]): Filter => ({ key:'status', values });
const type = (values:readonly string[]): Filter => ({ key:'type', values });
export function filters(area: Area): Filter[] {
  switch (area) {
    case 'units': return [classFilter];
    case 'lessons': return [{key:'unitId',source:'units'},status(PUBLISH_STATUSES)];
    case 'resources': return [{key:'lessonId',source:'lessons'},type(RESOURCE_TYPES)];
    case 'banks': return [{key:'subjectId',source:'subjects'},{key:'owner',label:'ownership',values:['own']}];
    case 'questions': return [{key:'bank',label:'questionBankId',source:'banks'},type(QUESTION_TYPES)];
    case 'assessments': return [classFilter,type(ASSESSMENT_TYPES),status(ASSESSMENT_STATUSES)];
    case 'submissions': case 'gradebook': return [{key:'assessment',source:'assessments'},status(['SUBMITTED','LATE','GRADED'])];
    case 'announcements': return [classFilter,status(PUBLISH_STATUSES)];
    case 'notifications': return [{key:'read',label:'readState',values:['unread','read']}];
    default: return [];
  }
}
const columns: Partial<Record<Area,string[]>> = {
  classes:['title','academicContext'],
  assessments:['title','sectionSubjectId','type','status','dueAt','totalPoints'],
  submissions:['studentId','status','submittedAt','score'], gradebook:['studentId','status','submittedAt','score'],
  announcements:['title','sectionSubjectId','status','publishedAt'],
  notifications:['title','createdAt','readState'],
};
export const columnFields = (area: Area) => columns[area] ?? definition(area)?.columns ?? [];

// The scheduling control represents a wall time in Palestine, even when the
// browser is in another timezone. Of two repeated times, choose the earlier one.
const wallFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone:SCHOOL_TIME_ZONE, calendar:'gregory', numberingSystem:'latn', hourCycle:'h23',
  year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit',
});
export function wallTime(value: string) {
  const parts = Object.fromEntries(wallFormat.formatToParts(new Date(value)).map(part => [part.type,part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute;
}
export function timestamp(local: string): string | undefined {
  const utc = Date.parse(local + 'Z');
  if (!Number.isFinite(utc)) return;
  const day = 86400000;
  const matches = [utc-day,utc,utc+day].map(probe => utc + probe - Date.parse(wallTime(new Date(probe).toISOString()) + 'Z'))
    .filter(candidate => wallTime(new Date(candidate).toISOString()) === local).sort((a,b) => a-b);
  return matches.length ? new Date(matches[0]).toISOString() : undefined;
}
