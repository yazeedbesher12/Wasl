import type { Locale, MeDto } from './index';

export interface OfflinePack {
  id: string;
  schoolId: string;
  studentId: string;
  lessonId: string;
  title: string;
  body: string;
  progress?: { answers: OfflineAnswer[]; result: OfflineResult };
  items: { id: string; text: string; options: { id: string; text: string }[]; hint?: string }[];
}
export interface OfflineAnswer { questionId: string; optionId: string; helped: boolean }
export interface OfflineResult { read: boolean; answered: number; correct: number; total: number }
export interface OfflineDraft {
  pack: OfflinePack;
  read: boolean;
  hints: string[];
  answers: OfflineAnswer[];
  synced?: OfflineResult;
  dirty: boolean;
}
export function restoreOfflineDraft(download: OfflinePack): OfflineDraft {
  const { progress, ...pack } = download;
  const answers = progress?.answers ?? [];
  return { pack, read: progress?.result.read ?? false, answers, dirty: false,
    hints: answers.filter(answer => answer.helped).map(answer => answer.questionId), synced: progress?.result };
}
export interface OfflineOwner { studentId: string; schoolId: string; locale: Locale }
export const OFFLINE_OWNER_KEY = 'wasl.offline.owner.v1';
export const offlineKey = (owner: Pick<OfflineOwner, 'studentId' | 'schoolId'>) =>
  'wasl.offline.packs.v1:' + owner.studentId + ':' + owner.schoolId;
export function offlineOwner(user: MeDto | null, locale: Locale): OfflineOwner | null {
  if (user?.activeRole !== 'STUDENT' || !user.activeSchoolId) return null;
  return { studentId: user.id, schoolId: user.activeSchoolId, locale };
}
export function offlineCopy(ar: boolean) {
  return {
    title: ar ? 'حزم التعلّم دون إنترنت' : 'Offline learning packs',
    download: ar ? 'نزّل هذا الدرس للتعلّم دون إنترنت' : 'Download this lesson for offline learning',
    downloaded: ar ? 'الحزمة محفوظة على هذا الجهاز.' : 'Pack saved on this device.',
    noPack: ar ? 'لا توجد أسئلة تدريب منشورة لهذه الوحدة بعد.' : 'No approved practice questions are published for this unit yet.',
    failure: ar ? 'تعذّر تنزيل الحزمة. تحقق من الاتصال وحاول مجددًا.' : 'Could not download the pack. Check your connection and try again.',
    storage: ar ? 'تعذّر الحفظ على هذا الجهاز.' : 'Could not save on this device.',
    open: ar ? 'افتح الحزم المحفوظة' : 'Open saved packs',
    empty: ar ? 'ما في حزم محفوظة على هذا الجهاز.' : 'There are no saved packs on this device.',
    read: ar ? 'أنهيت قراءة الدرس' : 'I finished reading the lesson',
    hint: ar ? 'اعرض التلميح' : 'Show hint',
    sync: ar ? 'زامن التقدّم' : 'Sync progress',
    pending: ar ? 'التقدّم محفوظ على جهازك وبانتظار المزامنة.' : 'Progress saved on this device and waiting to sync.',
    syncFailed: ar ? 'تعذّرت المزامنة. تقدّمك محفوظ على الجهاز.' : 'Sync failed. Your progress is still saved on this device.',
    synced: ar ? 'تمت مزامنة التقدّم' : 'Progress synced',
    remove: ar ? 'احذف النسخة المحفوظة على هذا الجهاز' : 'Remove saved copy from this device',
    checked: ar ? 'الإجابات الصحيحة بعد المزامنة' : 'Correct answers after sync',
    unavailable: ar ? 'هذه الحزمة لحساب طالب آخر أو انتهت جلسته. ادخل بنفس الحساب للمزامنة.' : 'Sign in to the student account that downloaded this pack to sync it.',
  };
}
