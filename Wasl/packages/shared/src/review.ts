export interface ReviewSkill {
  id: string; nameAr: string; nameEn: string; due: string; interval: number; streak: number; available: boolean;
}
export interface ReviewLearner {
  student: string; skills: ReviewSkill[]; day?: string; answered: number; total: number;
  current?: { id: string; text: string; options: { id: string; text: string }[]; canHelp: boolean; hint?: string };
  last?: { correct: boolean; helped: boolean; nextDue: string; lessons: { id: string; title: string }[] };
}
export interface ReviewHome { paused: boolean; classes: { id: string; label: string; students: ReviewLearner[] }[] }
export const reviewCopy = (ar: boolean) => ({
  title: ar ? 'المراجعة المتباعدة' : 'Spaced review',
  info: ar ? 'جلسة قصيرة حتى ٥ مهارات لكل صف. النجاح المستقل يباعد المراجعة والتعثر أو المساعدة يقرّبانها.' : 'A short session of up to 5 skills per class. Independent success spaces reviews out; difficulty or help brings them closer.',
  start: ar ? 'ابدأ مراجعة اليوم' : 'Start today’s review',
  empty: ar ? 'لا توجد مهارات متعلّمة مستحقة للمراجعة الآن.' : 'No learned skills are due for review right now.',
  noFresh: ar ? 'تحتاج بعض المهارات أسئلة جديدة معتمدة من المعلّم.' : 'Some skills need fresh teacher-approved questions.',
  paused: ar ? 'تتوقف المراجعة أثناء التشخيص أو الامتحان أو سؤال التحقق المستقل.' : 'Reviews pause during diagnostics, exams or independent verification.',
  help: ar ? 'تلميح (يُسجّل كمساعدة)' : 'Hint (records assistance)',
  done: ar ? 'اكتملت الجلسة. المراجعة القادمة حسب مواعيد المهارات.' : 'Session complete. Your skills will return when due.',
  retry: ar ? 'إعادة التحميل' : 'Reload', failed: ar ? 'تعذّر إتمام الطلب. أعد التحميل للتحقق من التقدم المحفوظ.' : 'Could not complete the request. Reload to check saved progress.',
  correct: ar ? 'إجابة صحيحة' : 'Correct answer', wrong: ar ? 'تحتاج مراجعة الخطوة' : 'Review this step',
  assisted: ar ? 'بمساعدة' : 'With help', due: ar ? 'المراجعة القادمة' : 'Next review',
  interval: ar ? 'الفاصل بالأيام' : 'Interval in days',
});
