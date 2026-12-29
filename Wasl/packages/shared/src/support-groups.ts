import type { PersonRef } from './support';

export interface SupportLesson { id: string; title: string }
export interface SupportSuggestion {
  skill: { id: string; nameAr: string; nameEn: string };
  level: 'weak' | 'developing';
  students: { student: PersonRef; score: number; observations: number; source: 'released' | 'adaptive' }[];
  recommendedLessonIds: string[];
}
export interface SupportGroupPreview { suggestions: SupportSuggestion[]; lessons: SupportLesson[] }
export interface SupportGroupAssignment {
  id: string;
  lesson: SupportLesson;
  skill: { id: string; nameAr: string; nameEn: string };
}
export const groupCopy = (ar: boolean) => ({
  title: ar ? 'مجموعات الدعم المقترحة' : 'Suggested support groups',
  assigned: ar ? 'دروس الدعم المعيّنة إليك' : 'Your assigned support lessons',
  chooseClass: ar ? 'اختر الصف' : 'Choose a class',
  lesson: ar ? 'اختر درس الدعم' : 'Choose a support lesson',
  recommended: ar ? 'مقترح' : 'Suggested',
  weak: ar ? 'دعم تأسيسي' : 'Foundational support',
  developing: ar ? 'تقوية المهارة' : 'Skill practice',
  released: ar ? 'نتائج منشورة' : 'Released results',
  adaptive: ar ? 'تقييم متكيّف مكتمل' : 'Completed adaptive assessment',
  send: ar ? 'عيّن الدرس للطلاب المحددين' : 'Assign lesson to selected students',
  saved: ar ? 'تم تعيين الدرس للطلاب المحددين.' : 'Lesson assigned to the selected students.',
  empty: ar ? 'لا توجد اقتراحات من الأدلة المتاحة حاليًا.' : 'No suggestions from the available evidence yet.',
  noLessons: ar ? 'انشر درسًا في هذا الصف لتتمكن من تعيينه.' : 'Publish a lesson in this class to assign it.',
  noneAssigned: ar ? 'لا توجد دروس دعم معيّنة حاليًا.' : 'No support lessons assigned yet.',
  loading: ar ? 'جارٍ التحميل…' : 'Loading…',
  error: ar ? 'تعذّر إتمام الطلب. أعد التحميل وحاول مرة أخرى.' : 'Could not complete the request. Reload and try again.',
  retry: ar ? 'إعادة التحميل' : 'Reload',
});
