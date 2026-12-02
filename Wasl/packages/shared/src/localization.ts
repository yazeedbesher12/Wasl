import type { Locale } from './index';

export const DEFAULT_LOCALE: Locale = 'ar';
export const LOCALE_STORAGE_KEY = 'wasl.locale';
export const SCHOOL_TIME_ZONE = 'Asia/Hebron';

export const commonMessages = {
  arabic: ['Arabic', 'العربية'],
  english: ['English', 'الإنجليزية'],
  save: ['Save', 'حفظ'],
  saving: ['Saving…', 'جارٍ الحفظ…'],
  cancel: ['Cancel', 'إلغاء'],
  close: ['Close', 'إغلاق'],
  loading: ['Loading…', 'جارٍ التحميل…'],
  retry: ['Try again', 'أعد المحاولة'],
  email: ['Email address', 'البريد الإلكتروني'],
  fullName: ['Full name', 'الاسم الكامل'],
  preferredLanguage: ['Preferred language', 'اللغة المفضّلة'],
  missing: ['Not provided', 'غير محدّد'],
  invalidInput: ['Check the information you entered and try again.', 'راجع البيانات التي أدخلتها، ثم أعد المحاولة.'],
  sessionEnded: ['Your session ended. Sign in again.', 'انتهت جلستك. سجّل الدخول من جديد.'],
  accessDenied: ['Your account cannot perform this action.', 'لا يملك حسابك صلاحية تنفيذ هذا الإجراء.'],
  recordUnavailable: ['This record may no longer be available. Refresh the page and try again.', 'قد لا يكون هذا السجل متاحًا. حدّث الصفحة ثم أعد المحاولة.'],
  changeConflict: ['The record has changed. Refresh the page and try again.', 'تغيّر السجل. حدّث الصفحة ثم أعد المحاولة.'],
  serviceUnavailable: ['Could not reach the service. Try again shortly.', 'تعذّر الاتصال بالخدمة. أعد المحاولة بعد قليل.'],
  tooManyRequests: ['Too many requests. Wait a moment and try again.', 'أُرسلت طلبات كثيرة. انتظر قليلًا ثم أعد المحاولة.'],
} as const;

export function preferredLocale(value?: string | null): Locale | undefined {
  return value === 'ar' || value === 'en' ? value : undefined;
}

export function localeDirection(locale: Locale) {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

const regionalLocale = (locale: Locale) => locale === 'ar' ? 'ar-PS' : 'en-GB';

export function formatSchoolDate(locale: Locale, value: string, time = false) {
  if (!Number.isFinite(Date.parse(value))) return '—';
  return new Intl.DateTimeFormat(regionalLocale(locale), {
    calendar: 'gregory',
    timeZone: SCHOOL_TIME_ZONE,
    dateStyle: 'medium',
    ...(time ? { timeStyle: 'short' } : {}),
  }).format(new Date(value));
}

export function formatSchoolNumber(locale: Locale, value: number) {
  return new Intl.NumberFormat(regionalLocale(locale)).format(value);
}

export function hasArabicLetter(value: string) {
  return /(?=\p{L})\p{Script=Arabic}/u.test(value);
}

export function isArabicSchoolName(value?: string | null): value is string {
  return typeof value === 'string' && value.length >= 2 && value.length <= 200 && hasArabicLetter(value);
}

export function isCorruptedArabicName(value?: string | null) {
  return Boolean(value && /\uFFFD|\?{2,}|[ØÙÃÂ][\u0080-\u00bf\u0152-\u017f\u2010-\u203a]/u.test(value));
}

/** The canonical name is also the fallback for clients that predate bilingual names. */
export function schoolEnglishName(name: string, nameAr?: string | null) {
  if (name === nameAr || (hasArabicLetter(name) && !/\p{Script=Latin}/u.test(name))) return null;
  return name;
}

export function localizedSchoolName(school: { name: string; nameAr?: string | null; nameEn?: string | null }, locale: Locale) {
  const arabic = isCorruptedArabicName(school.nameAr) ? null : school.nameAr;
  const english = school.nameEn === undefined ? schoolEnglishName(school.name, school.nameAr) : school.nameEn;
  return (locale === 'ar' ? arabic || english : english || arabic) || school.name;
}
