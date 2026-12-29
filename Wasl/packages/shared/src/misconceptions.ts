import type { AdaptiveCatalog, AdaptiveSetup } from './adaptive';
import type { SetupField } from './adaptive-form';

export interface MisconceptionDefinition {
  id: string; skillId: string; nameAr: string; nameEn: string; lessonIds: string[];
}
export interface MisconceptionTag { optionId: string; misconceptionId: string }
export type MisconceptionStatus = 'suspected' | 'supported' | 'inconclusive';
export type MisconceptionDecision = 'CONFIRM' | 'REJECT' | 'CORRECT';
export interface MisconceptionReview {
  decision: MisconceptionDecision; note: string; by: string; at: string; replacementId?: string;
}
export interface MisconceptionFinding {
  id: string; skillId: string; nameAr?: string; nameEn?: string; status: MisconceptionStatus;
  observations: number; matching: number; independent: number;
  decision?: MisconceptionDecision; review?: MisconceptionReview; reviews?: MisconceptionReview[];
  lessons: { id: string; title: string }[];
  canConfirm?: boolean; noFresh?: boolean; revision?: number;
  evidence?: { questionId: string; text: string; selected: string; correct: boolean; helped: boolean; confirmation: boolean }[];
}
export interface MisconceptionSummary {
  findings: MisconceptionFinding[];
  reviewTarget?: { sessionId: string; revision: number; alternatives: { id: string; skillId: string; nameAr: string; nameEn: string }[] };
}

export function misconceptionCopy(ar: boolean) {
  return {
    title: ar ? 'أنماط الأخطاء المحتملة' : 'Possible error patterns',
    info: ar ? 'الاستنتاج تعليمي مبدئي، ويمكن للمعلّم مراجعته. الخطأ الواحد لا يؤكد مفهومًا خاطئًا.' : 'These are provisional learning observations, open to teacher review. One error does not confirm a misconception.',
    configure: ar ? 'إعداد أنماط الأخطاء (اختياري)' : 'Configure error patterns (optional)',
    configureInfo: ar ? 'اربط إجابة خاطئة بالنمط نفسه في سؤالين مختلفين على الأقل. اختر درسًا علاجيًا منشورًا.' : 'Map a wrong option to the same pattern in at least two different questions. Choose a published remedial lesson.',
    add: ar ? 'إضافة نمط خطأ' : 'Add error pattern', remove: ar ? 'حذف النمط' : 'Remove pattern',
    pending: ar ? 'نحتاج سؤالًا مختلفًا للتحقق من طريقة الحل.' : 'A different question can help check your approach.',
    verify: ar ? 'تحقق بسؤال إضافي' : 'Verify with another question',
    confirming: ar ? 'سؤال تحقق مستقل قبل اختيار العلاج' : 'Independent verification before choosing support',
    noFresh: ar ? 'لا يوجد سؤال تحقق جديد معتمد. يحتاج المعلّم إلى إضافة نشاط بأسئلة مختلفة.' : 'No fresh approved verification question. Ask your teacher for an activity with different questions.',
    counts: (f: MisconceptionFinding) => ar ? `أدلة: ${f.observations} · نمط مطابق: ${f.matching} · محاولات مستقلة: ${f.independent}` : `Evidence: ${f.observations} · Matching pattern: ${f.matching} · Independent attempts: ${f.independent}`,
    status: { suspected: ar ? 'اشتباه يحتاج تحققًا' : 'Suspected; verification needed', supported: ar ? 'نمط تدعمه إجابات التحقق' : 'Pattern supported by verification', inconclusive: ar ? 'التحقق لا يدعم النمط بشكل كافٍ' : 'Verification does not sufficiently support this pattern' },
    decisions: { CONFIRM: ar ? 'تأكيد المعلّم' : 'Teacher confirmed', REJECT: ar ? 'رفض المعلّم' : 'Teacher rejected', CORRECT: ar ? 'تصحيح المعلّم' : 'Teacher corrected' },
    note: ar ? 'سبب المراجعة' : 'Review reason', replacement: ar ? 'النمط المصحّح' : 'Corrected pattern',
    save: ar ? 'حفظ المراجعة' : 'Save review', history: ar ? 'سجل مراجعات المعلّم' : 'Teacher review history',
    evidence: ar ? 'الإجابة المختارة' : 'Selected answer', assisted: ar ? 'بمساعدة' : 'Assisted', independent: ar ? 'مستقلة' : 'Independent',
  };
}

export function misconceptionForm(catalog: AdaptiveCatalog[], d: AdaptiveSetup, ar: boolean) {
  const cls = catalog.find(c => c.id === d.sectionSubjectId);
  const definitions = d.misconceptions ?? [];
  const update = (id: string, patch: Partial<MisconceptionDefinition>) => ({ ...d, misconceptions: definitions.map(m => m.id === id ? { ...m, ...patch } : m) });
  return {
    add: () => ({ ...d, misconceptions: [...definitions, { id: 'pattern-' + (Math.max(0, ...definitions.map(m => Number(m.id.split('-').at(-1)) || 0)) + 1), skillId: d.targetIds[0] ?? '', nameAr: '', nameEn: '', lessonIds: [] }] }),
    canAdd: !!cls && !!d.targetIds.length && definitions.length < 10,
    rows: definitions.map(m => ({ id: m.id,
      remove: () => ({ ...d, misconceptions: definitions.filter(x => x.id !== m.id), items: d.items.map(i => ({ ...i, misconceptionTags: i.misconceptionTags?.filter(t => t.misconceptionId !== m.id) })) }),
      fields: [
        { label: ar ? 'المهارة' : 'Skill', value: m.skillId, options: (cls?.skills ?? []).map(s => ({ value: s.id, label: ar ? s.nameAr : s.nameEn })), change: skillId => ({ ...update(m.id, { skillId }), items: d.items.map(i => ({ ...i, misconceptionTags: i.misconceptionTags?.filter(t => t.misconceptionId !== m.id) })) }) },
        { label: 'اسم النمط بالعربية', value: m.nameAr, change: nameAr => update(m.id, { nameAr }) },
        { label: 'Pattern name in English', value: m.nameEn, change: nameEn => update(m.id, { nameEn }) },
        { label: ar ? 'درس علاجي منشور' : 'Published remedial lesson', value: m.lessonIds[0] ?? '', options: [{ value: '', label: ar ? 'بدون درس مخصص' : 'No specific lesson' }, ...(cls?.lessons ?? []).map(l => ({ value: l.id, label: l.title }))], change: id => update(m.id, { lessonIds: id ? [id] : [] }) },
      ] as SetupField[],
    })),
  };
}
