import { commonMessages, formatSchoolNumber, type Locale } from '@wasl/shared';

export { isCorruptedArabicName as corruptArabic, localizedSchoolName as displaySchoolName } from '@wasl/shared';

const copy = {
  ...commonMessages,
  brand: ['Wasl', 'وصل'],
  platform: ['Platform administration', 'إدارة المنصة'],
  overview: ['Overview', 'نظرة عامة'],
  schools: ['Schools', 'المدارس'],
  account: ['Account', 'الحساب'],
  navigation: ['Main navigation', 'التنقل الرئيسي'],
  breadcrumbs: ['Breadcrumbs', 'مسار التنقل'],
  skip: ['Skip to content', 'انتقل إلى المحتوى'],
  openMenu: ['Open navigation', 'افتح قائمة التنقل'],
  language: ['Interface language', 'لغة الواجهة'],
  logout: ['Sign out', 'تسجيل الخروج'],
  role: ['Platform administrator', 'مدير المنصة'],
  roleRequired: ['This workspace requires a Platform Administrator account.', 'تتطلب مساحة العمل هذه حساب مدير المنصة.'],
  returnHome: ['Go to your workspace', 'انتقل إلى مساحة عملك'],
  login: ['Sign in', 'تسجيل الدخول'],
  overviewDescription: ['Monitor school access and manage the schools on your platform.', 'أدِر مدارس المنصّة وتابع حالة تفعيلها.'],
  schoolDirectory: ['School directory', 'دليل المدارس'],
  directoryDescription: ['Find schools, manage school profiles, and control platform access.', 'ابحث عن المدارس وأدِر ملفاتها وتحكّم في الوصول إلى المنصة.'],
  total: ['Total schools', 'إجمالي المدارس'],
  activeSchools: ['Active schools', 'المدارس النشطة'],
  suspendedSchools: ['Suspended schools', 'المدارس المعلّقة'],
  teachers: ['Teachers', 'المعلّمون'],
  students: ['Students', 'الطلاب'],
  recent: ['Recently added schools', 'المدارس المضافة مؤخرًا'],
  recentDescription: ['Open a school to view its profile and access settings.', 'افتح مدرسة لعرض ملفها وإعدادات الوصول.'],
  distribution: ['School access', 'حالة وصول المدارس'],
  quickActions: ['Quick actions', 'إجراءات سريعة'],
  browse: ['Browse schools', 'تصفّح المدارس'],
  add: ['Add school', 'إضافة مدرسة'],
  school: ['School', 'المدرسة'],
  status: ['Status', 'الحالة'],
  dateAdded: ['Date added', 'تاريخ الإضافة'],
  actions: ['Actions', 'الإجراءات'],
  view: ['View', 'عرض'],
  edit: ['Edit', 'تعديل'],
  active: ['Active', 'نشطة'],
  suspended: ['Suspended', 'معلّقة'],
  suspend: ['Suspend', 'تعليق'],
  reactivate: ['Reactivate', 'إعادة تفعيل'],
  suspendTitle: ['Suspend this school?', 'هل تريد تعليق هذه المدرسة؟'],
  reactivateTitle: ['Reactivate this school?', 'هل تريد إعادة تفعيل هذه المدرسة؟'],
  suspendBody: ['School members will lose access to this school until it is reactivated. School records are kept.', 'سيفقد الأعضاء الوصول إلى المدرسة حتى تُعاد تفعيلها. ستبقى سجلات المدرسة محفوظة.'],
  reactivateBody: ['School members with active memberships will regain access to this school.', 'سيستعيد الأعضاء ذوو العضويات النشطة الوصول إلى هذه المدرسة.'],
  suspendedNotice: ['School suspended.', 'تم تعليق المدرسة.'],
  reactivatedNotice: ['School reactivated.', 'تمت إعادة تفعيل المدرسة.'],
  noSchools: ['No schools yet', 'لا توجد مدارس بعد'],
  noSchoolsBody: ['Create a school to start your directory.', 'أضف مدرسة للبدء في بناء الدليل.'],
  noMatches: ['No matching schools', 'لا توجد مدارس مطابقة'],
  noMatchesBody: ['Try another name or reset the status filter.', 'جرّب اسمًا آخر أو أعد ضبط عامل تصفية الحالة.'],
  search: ['Search schools', 'البحث عن المدارس'],
  searchPlaceholder: ['Search by English or Arabic name', 'ابحث بالاسم الإنجليزي أو العربي'],
  searchAction: ['Search', 'بحث'],
  allStatuses: ['All statuses', 'جميع الحالات'],
  clear: ['Clear filters', 'مسح التصفية'],
  previous: ['Previous', 'السابق'],
  next: ['Next', 'التالي'],
  pagination: ['School directory pages', 'صفحات دليل المدارس'],
  pageSize: ['Schools per page', 'عدد المدارس في الصفحة'],
  page: ['Page', 'صفحة'],
  pageUnavailable: ['This page is empty', 'هذه الصفحة فارغة'],
  pageUnavailableBody: ['The directory may have changed. Return to the last available page.', 'ربما تغيّر الدليل. عُد إلى آخر صفحة متاحة.'],
  lastPage: ['Last available page', 'آخر صفحة متاحة'],
  of: ['of', 'من'],
  showing: ['Showing', 'عرض'],
  back: ['Back to schools', 'العودة إلى المدارس'],
  backToSchool: ['Back to school', 'العودة إلى المدرسة'],
  schoolProfile: ['School profile', 'ملف المدرسة'],
  fullSchoolName: ['View full school name', 'عرض اسم المدرسة كاملًا'],
  create: ['Create school', 'إنشاء مدرسة'],
  editSchool: ['Edit school', 'تعديل المدرسة'],
  createDescription: ['Enter the school details. New schools are active when created.', 'أدخل بيانات المدرسة. تكون المدارس الجديدة نشطة عند إنشائها.'],
  editDescription: ['Update the names and preferred language for this school.', 'حدّث أسماء المدرسة ولغتها المفضلة.'],
  name: ['School name in English', 'اسم المدرسة بالإنجليزية'],
  nameAr: ['School name in Arabic', 'اسم المدرسة بالعربية'],
  nameHint: ['Optional. Leave blank if the school has no English name.', 'اختياري. اتركه فارغًا إذا لم يكن للمدرسة اسم بالإنجليزية.'],
  englishNameLength: ['Use between 2 and 200 characters for the English name.', 'أدخل اسمًا بالإنجليزية من حرفين إلى ٢٠٠ حرف.'],
  namePlaceholder: ['e.g. Wadi Al-Tin Basic School', 'Wadi Al-Tin Basic School'],
  nameArPlaceholder: ['مدرسة وادي التين الأساسية', 'مدرسة وادي التين الأساسية'],
  nameArHint: ['Use the school’s official Arabic name.', 'اكتب اسم المدرسة الرسمي بالعربية.'],
  arabicNameRequired: ['Enter a school name in Arabic (2 to 200 characters).', 'أدخل اسم المدرسة بالعربية، من حرفين إلى ٢٠٠ حرف.'],
  schoolLanguage: ['School language', 'لغة المدرسة'],
  schoolLanguageHint: ['Arabic is selected for new schools. Choose English if the school prefers it.', 'العربية هي اللغة الافتراضية للمدارس الجديدة. اختر الإنجليزية إذا كانت المدرسة تفضّلها.'],
  confirm: ['Confirm', 'تأكيد'],
  schoolCreated: ['School created.', 'تم إنشاء المدرسة.'],
  schoolSaved: ['School details saved.', 'تم حفظ بيانات المدرسة.'],
  schoolId: ['School ID', 'معرّف المدرسة'],
  people: ['School membership', 'عضويات المدرسة'],
  peopleDescription: ['Counts of active teacher and student memberships.', 'عدد عضويات المعلّمين والطلاب النشطة.'],
  totalsHelp: ['Teacher and student totals count active memberships across schools.', 'إجماليات المعلّمين والطلاب تحسب العضويات النشطة عبر المدارس.'],
  corrupted: ['The stored Arabic name is unreadable. The directory shows the other saved name when available.', 'الاسم العربي المحفوظ غير مقروء. يعرض الدليل الاسم الآخر إن وُجد.'],
  schoolAdministrators: ['School administrators', 'مديرو المدرسة'],
  assignDescription: ['Assign or reactivate a school administrator membership for an existing account, or create a new account for this school.', 'عيّن أو أعد تفعيل عضوية مدير المدرسة لحساب قائم، أو أنشئ حسابًا جديدًا لهذه المدرسة.'],
  assignInactive: ['Reactivate this school before assigning an administrator.', 'أعد تفعيل المدرسة قبل تعيين مدير لها.'],
  existingAccount: ['Existing account', 'حساب قائم'],
  newAccount: ['New account', 'حساب جديد'],
  accountType: ['Account type', 'نوع الحساب'],
  assign: ['Assign administrator', 'تعيين مدير'],
  assigned: ['School administrator assigned.', 'تم تعيين مدير المدرسة.'],
  emailInvalid: ['Enter a valid email address.', 'أدخل عنوان بريد إلكتروني صحيحًا.'],
  nameRequired: ['Enter a name of up to 200 characters.', 'أدخل اسمًا لا يتجاوز ٢٠٠ حرف.'],
  fullNamePlaceholder: ['e.g. ليان ناصر', 'مثل: ليان ناصر'],
  password: ['Initial password', 'كلمة المرور الأولية'],
  passwordHint: ['Use at least 12 characters. A short phrase can be easier to remember.', 'استخدم ١٢ حرفًا على الأقل. يمكنك اختيار عبارة قصيرة يسهل تذكّرها.'],
  passwordMin: ['Enter at least 12 characters.', 'أدخل ١٢ حرفًا على الأقل.'],
  passwordLong: ['The password is too long. Use a shorter phrase.', 'كلمة المرور طويلة. استخدم عبارة أقصر.'],
  administratorExists: ['This account is already a school administrator.', 'هذا الحساب معيّن بالفعل لإدارة المدرسة.'],
  existingAccountOnly: ['This email already belongs to an account. Choose Existing account to assign it.', 'هذا البريد مرتبط بحساب قائم. اختر «حساب قائم» لتعيينه.'],
  newAccountRequired: ['No account uses this email. Check the address or choose New account.', 'لا يوجد حساب بهذا البريد. تحقّق من العنوان أو اختر «حساب جديد».'],
  profile: ['Profile information', 'معلومات الملف الشخصي'],
  profileDescription: ['Manage your display name and preferred language.', 'أدِر اسمك المعروض ولغتك المفضلة.'],
  preferredLanguageHint: ['Your account language applies on devices without a separately selected interface language.', 'تُستخدم لغة حسابك على الأجهزة التي لم تختر فيها لغة للواجهة.'],
  accountSaved: ['Profile saved.', 'تم حفظ الملف الشخصي.'],
  accessRole: ['Access role', 'دور الوصول'],
  workspace: ['Workspace', 'مساحة العمل'],
  switchWorkspace: ['Switch workspace', 'تبديل مساحة العمل'],
  workspaceUnavailable: ['Could not switch workspaces. Check your school access and try again.', 'تعذّر تبديل مساحة العمل. تحقّق من صلاحية وصولك إلى المدرسة ثم أعد المحاولة.'],
  profileEmailHelp: ['This is the address you use to sign in.', 'هذا هو عنوان البريد المستخدم لتسجيل الدخول.'],
  activity: ['Activity', 'سجل النشاط'],
  activityDescription: ['Every school-management action taken by platform administrators, newest first.', 'كل إجراء نفّذه مديرو المنصة على المدارس، الأحدث أولًا.'],
  activityLog: ['Activity log', 'سجل النشاط'],
  allActions: ['All actions', 'كل الإجراءات'],
  action: ['Action', 'الإجراء'],
  by: ['By', 'بواسطة'],
  when: ['When', 'الوقت'],
  noActivity: ['No activity yet', 'لا يوجد نشاط بعد'],
  noActivityBody: ['Actions such as adding or suspending a school will appear here.', 'ستظهر هنا الإجراءات مثل إضافة مدرسة أو تعليقها.'],
  unknownPerson: ['Unavailable account', 'حساب غير متاح'],
  unknownSchool: ['Unavailable school', 'مدرسة غير متاحة'],
  SCHOOL_CREATED: ['School added', 'إضافة مدرسة'],
  SCHOOL_UPDATED: ['School details changed', 'تعديل بيانات مدرسة'],
  SCHOOL_SUSPENDED: ['School suspended', 'تعليق مدرسة'],
  SCHOOL_REACTIVATED: ['School reactivated', 'إعادة تفعيل مدرسة'],
  ADMIN_ASSIGNED: ['School administrator assigned', 'تعيين مدير مدرسة'],
  changedFields: ['Changed', 'التغييرات'],
  field_nameAr: ['Arabic name', 'الاسم بالعربية'],
  field_nameEn: ['English name', 'الاسم بالإنجليزية'],
  field_locale: ['Default language', 'اللغة الافتراضية'],
} as const;

export type CopyKey = keyof typeof copy;
export function translation(locale: Locale) {
  return (key: CopyKey) => copy[key][locale === 'ar' ? 1 : 0];
}

export function schoolResultCount(locale: Locale, total: number) {
  const count = formatSchoolNumber(locale, total);
  const category = new Intl.PluralRules(locale === 'ar' ? 'ar-PS' : 'en-GB').select(total);
  if (locale === 'en') return category === 'one' ? `${count} school` : `${count} schools`;
  switch (category) {
    case 'zero': return 'لا توجد مدارس';
    case 'one': return 'مدرسة واحدة';
    case 'two': return 'مدرستان';
    case 'few': return `${count} مدارس`;
    default: return `${count} مدرسة`;
  }
}

export function requestMessage(error: unknown): CopyKey {
  const response = error as { status?: number; body?: { message?: string } };
  const message = response?.body?.message;
  switch (message) {
    case 'Administrator membership already exists': return 'administratorExists';
    case 'For an existing identity supply email only; profile and password are not overwritten': return 'existingAccountOnly';
    case 'A new identity requires fullName and password': return 'newAccountRequired';
    case 'Password exceeds 72 UTF-8 bytes': return 'passwordLong';
    case 'Enter a valid Arabic school name': return 'arabicNameRequired';
  }
  switch (response?.status) {
    case 400: return 'invalidInput';
    case 401: return 'sessionEnded';
    case 403: return 'accessDenied';
    case 404: return 'recordUnavailable';
    case 409: return 'changeConflict';
    case 429: return 'tooManyRequests';
    default: return 'serviceUnavailable';
  }
}

export const directoryPath = '/admin/schools';
export function schoolPath(id: string, directory = directoryPath, edit = false) {
  const returnTo = directory === directoryPath ? '' : '?' + new URLSearchParams({ returnTo: directory });
  return `${directoryPath}/${encodeURIComponent(id)}${edit ? '/edit' : ''}${returnTo}`;
}
export function directoryReturn(value: string | string[] | undefined) {
  return typeof value === 'string' && value.startsWith(directoryPath + '?') ? directoryPath + '?' + new URLSearchParams(value.slice(directoryPath.length + 1)) : directoryPath;
}
