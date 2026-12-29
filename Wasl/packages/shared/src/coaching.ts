import type { AdaptiveSkill } from './adaptive';

export const SUPPORT_ACTIONS = ['recommended', 'start', 'hint', 'example', 'simpler', 'less', 'foundation'] as const;
export type SupportAction = typeof SUPPORT_ACTIONS[number];
export type SupportLevel = 'guide' | 'hint' | 'example' | 'foundation';
export interface SupportSummary {
  skill: AdaptiveSkill; misses: number; levels: (SupportLevel | 'lesson')[]; checks: number;
  independent: number; assisted: number; needsTeacher: boolean;
  last?: 'independent' | 'assisted' | 'missed';
}
export interface Coaching {
  skill: AdaptiveSkill; prerequisite: boolean; recommended: SupportLevel; revision: number;
  lessons: { id: string; title: string }[];
  message?: { level: SupportLevel; text?: string; fallback: boolean; locale: 'ar' | 'en' };
  check?: { id: string; text: string; options: { id: string; text: string }[]; helped: boolean; confirmation?: boolean };
  noFresh?: boolean; needsTeacher: boolean; pauseForCheck: boolean;
}

export function coachingCopy(ar: boolean) {
  const levels = ar ? { guide: 'سؤال موجّه', hint: 'تلميح', example: 'مثال محلول', foundation: 'مراجعة الأساسيات', lesson: 'درس منشور' }
    : { guide: 'Guiding question', hint: 'Hint', example: 'Worked example', foundation: 'Review the basics', lesson: 'Published lesson' };
  const actions: Record<SupportAction, string> = ar ? {
    start: 'ساعدني لأبدأ', hint: 'تلميح', example: 'مثال آخر', simpler: 'شرح أبسط', less: 'مساعدة أقل', foundation: 'اشرح الأساسيات', recommended: 'الدعم المقترح',
  } : { start: 'Help me start', hint: 'Hint', example: 'Another example', simpler: 'Simpler explanation',
    less: 'Less assistance', foundation: 'Explain the basics', recommended: 'Suggested support' };
  return {
    levels, actions,
    name: (s: AdaptiveSkill) => ar ? s.nameAr : s.nameEn,
    check: ar ? 'تحقق من فهمي بسؤال جديد' : 'Check my understanding',
    independent: ar ? 'حاول بنفسك. طلب تلميح سيُسجّل كمساعدة.' : 'Try it independently. Requesting help will count as assistance.',
    assisted: ar ? 'سُجّلت المساعدة لهذا السؤال.' : 'Help was recorded for this question.',
    gap: ar ? 'تكررت الصعوبة في مهارة سابقة تعتمد عليها هذه الخطوة. ابدأ بمراجعتها.' : 'Recent attempts show a gap in this prerequisite. Review it before the next step.',
    why: ar ? 'استنادًا إلى محاولاتك والمساعدة السابقة' : 'Based on your attempts and previous help',
    teacher: ar ? 'اطلب من معلّمك شرح هذه الخطوة قبل المحاولة التالية.' : 'Ask your teacher to work through this step with you before trying again.',
    unavailable: ar ? 'الشرح غير متاح الآن. راجع الدرس المنشور أو أعد المحاولة. حُفظ تقدمك.' : 'Explanation unavailable. Review the published lesson or try again. Your progress is saved.',
    noLesson: ar ? 'لا يوجد درس منشور مناسب حاليًا. أعد المحاولة لاحقًا.' : 'No matching published lesson yet. Try again later.',
    noFresh: ar ? 'لا يوجد سؤال جديد معتمد لهذه المهارة. اطلب من معلّمك إضافة أسئلة.' : 'No fresh approved question for this skill. Ask your teacher for more questions.',
    locked: ar ? 'تتوقف المساعدة أثناء التشخيص أو الامتحان المفتوح أو سؤال التحقق أو جلسة المراجعة.' : 'Help pauses during a diagnostic, open exam, independent check or review session.',
    results: (s: SupportSummary) => ar
      ? 'محاولات غير صحيحة ' + s.misses + ' · أسئلة تحقق ' + s.checks + ' · صحيحة باستقلالية ' + s.independent + ' · صحيحة بمساعدة ' + s.assisted
      : 'Missed attempts ' + s.misses + ' · Follow-up checks ' + s.checks + ' · Correct independently ' + s.independent + ' · Correct with help ' + s.assisted,
    last: ar ? { independent: 'أجبت بشكل صحيح دون مساعدة.', assisted: 'أجبت بشكل صحيح بمساعدة. جرّب بنفسك لاحقًا.', missed: 'لم تنجح المحاولة الأخيرة. راجع الخطوة الصعبة.' }
      : { independent: 'Correct on your own on the last check.', assisted: 'Correct with help. Try independently next time.', missed: 'The last check was incorrect. Review the difficult step.' },
  };
}
