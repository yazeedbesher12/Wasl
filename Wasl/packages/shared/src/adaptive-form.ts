import type { AdaptiveCatalog, AdaptiveSetup, AdaptiveSkill, FindingRow } from './adaptive';

export const newSetup = (): AdaptiveSetup => ({
  sectionSubjectId: '', unitId: '', bankId: '', targetIds: [], items: [], mode: 'DIAGNOSTIC', limit: 10,
});

export const adaptiveCopy = (ar: boolean) => ({
  title: ar ? 'التشخيص والتدريب التكيّفي' : 'Adaptive diagnosis and practice',
  info: ar ? 'تُحفظ الإجابات تلقائيًا. لا يؤثر النشاط على العلامات الرسمية.' : 'Answers save automatically. These activities do not affect official grades.',
  DIAGNOSTIC: ar ? 'تشخيص دون تلميحات' : 'Diagnostic without hints',
  PRACTICE: ar ? 'تدريب' : 'Practice',
  start: ar ? 'ابدأ' : 'Start',
  retry: ar ? 'إعادة التحميل' : 'Reload',
  failed: ar ? 'تعذّر إتمام الطلب. أعد التحميل للتحقق من آخر إجابة محفوظة.' : 'Could not finish the request. Reload to check the last saved answer.',
  hint: ar ? 'عرض تلميح وتسجيل المساعدة' : 'Show hint and record assistance',
  empty: ar ? 'لا توجد أنشطة لعرضها بعد.' : 'No activities to show yet.',
  publish: ar ? 'اعتماد الأسئلة ونشر النشاط' : 'Approve questions and publish',
  create: ar ? 'إنشاء نشاط' : 'Create activity',
  limit: ar ? 'اكتمل عدد الأسئلة' : 'Question limit reached',
  exhausted: ar ? 'نفدت الأسئلة المعتمدة قبل بلوغ الحد.' : 'The approved pool ran out before the limit.',
  saved: ar ? 'إجابات محفوظة' : 'Answers saved',
  working: ar ? 'جارٍ التحميل…' : 'Loading…',
  lesson: ar ? 'درس' : 'Lesson',
  close: ar ? 'إغلاق' : 'Close',
  skill: (s: AdaptiveSkill) => ar ? s.nameAr : s.nameEn,
});

export function explain(row: FindingRow, ar: boolean) {
  const label = {
    mastered: ar ? 'متقن' : 'Mastered', practice: ar ? 'يحتاج إلى تدريب' : 'Needs practice',
    foundation: ar ? 'يحتاج إلى تعليم تأسيسي' : 'Needs foundational instruction',
    insufficient: ar ? 'أدلة غير كافية' : 'Insufficient evidence',
  }[row.finding];
  const counts = ar
    ? 'المحاولات ' + row.total + '، صحيحة باستقلالية ' + row.independent + '، صحيحة بمساعدة ' + row.assisted + '، استخدام المساعدة ' + row.helped
    : row.total + ' attempted · ' + row.independent + ' correct independently · ' + row.assisted + ' correct with help · ' + row.helped + ' hints used';
  const reason = !row.available ? (ar ? 'لا توجد أسئلة معتمدة لهذه المهارة.' : 'No approved questions for this skill.')
    : row.finding === 'insufficient' ? (ar ? 'نحتاج إلى محاولات إضافية.' : 'More observations are needed.')
    : row.finding === 'foundation' ? (ar ? 'معظم الإجابات غير صحيحة. راجع الأساسيات.' : 'Most attempts were incorrect. Review the basics.')
    : row.finding === 'practice' ? (ar ? 'نحتاج إلى نجاح مستقل أكثر اتساقًا.' : 'Aim for more consistent independent success.')
    : (ar ? 'نجاح مستقل ومتكرر.' : 'Repeated independent success.');
  return { label, counts, reason };
}

export interface SetupField {
  label: string; value: string; options?: { value: string; label: string }[];
  change: (value: string) => AdaptiveSetup; numeric?: boolean;
}

// Shared form transitions clear stale approvals when the class, targets or bank change.
export function setupForm(catalog: AdaptiveCatalog[], d: AdaptiveSetup, ar: boolean) {
  const t = adaptiveCopy(ar);
  const cls = catalog.find(c => c.id === d.sectionSubjectId);
  const bank = cls?.banks.find(b => b.id === d.bankId);
  const fields: SetupField[] = [
    { label: ar ? 'الصف' : 'Class', value: d.sectionSubjectId, change: v => ({ ...newSetup(), sectionSubjectId: v }),
      options: catalog.map(c => ({ value: c.id, label: (ar ? c.nameAr : c.nameEn) + ' · ' + c.section })) },
    { label: ar ? 'الوحدة' : 'Unit', value: d.unitId, change: v => ({ ...d, unitId: v }),
      options: (cls?.units ?? []).map(u => ({ value: u.id, label: u.title })) },
    { label: ar ? 'بنك الأسئلة' : 'Question bank', value: d.bankId, change: v => ({ ...d, bankId: v, items: [], misconceptions: [] }),
      options: (cls?.banks ?? []).map(b => ({ value: b.id, label: b.name })) },
    { label: ar ? 'النمط' : 'Mode', value: d.mode, change: v => ({ ...d, mode: v === 'PRACTICE' ? v : 'DIAGNOSTIC' }),
      options: ['DIAGNOSTIC', 'PRACTICE'].map((value, i) => ({ value, label: i ? t.PRACTICE : t.DIAGNOSTIC })) },
    { label: ar ? 'عدد الأسئلة (١–٥٠)' : 'Question limit (1–50)', value: String(d.limit || ''), numeric: true,
      change: v => ({ ...d, limit: Number(v) || 0 }) },
  ];
  const skills = cls?.skills ?? [];
  const targets = skills.map(s => {
    const selected = d.targetIds.includes(s.id);
    return { id: s.id, label: t.skill(s), selected, toggle: () => ({ ...d, items: [],
      misconceptions: [], targetIds: selected ? d.targetIds.filter(id => id !== s.id) : [...d.targetIds, s.id] }) };
  });
  const eligible = new Set(d.targetIds);
  for (const id of eligible) skills.find(s => s.id === id)?.prerequisiteIds.forEach(p => eligible.add(p));
  const questions = (bank?.questions ?? []).flatMap(q => {
    const options = skills.filter(s => eligible.has(s.id) && (!q.skillIds.length || q.skillIds.includes(s.id)));
    if (!options.length) return [];
    const item = d.items.find(i => i.id === q.id);
    const rest = d.items.filter(i => i.id !== q.id);
    const controls: SetupField[] = [];
    if (item) {
      controls.push({ label: ar ? 'المهارة' : 'Skill', value: item.skillId,
        options: options.map(s => ({ value: s.id, label: t.skill(s) })),
        change: skillId => ({ ...d, items: [...rest, { ...item, skillId, misconceptionTags: [] }] }) },
      { label: ar ? 'الصعوبة' : 'Difficulty', value: String(item.difficulty),
        options: (ar ? ['سهل', 'متوسط', 'متقدم'] : ['Easy', 'Medium', 'Advanced']).map((label, i) => ({ value: String(i + 1), label })),
        change: v => ({ ...d, items: [...rest, { ...item, difficulty: Number(v) }] }) });
      if (d.mode === 'PRACTICE') controls.push({ label: ar ? 'تلميح اختياري' : 'Optional hint', value: item.hint ?? '',
        change: hint => ({ ...d, items: [...rest, { ...item, hint }] }) });
    }
    if (item) for (const option of q.options?.filter(o => !o.isCorrect) ?? []) {
      controls.push({ label: (ar ? 'نمط الإجابة: ' : 'Error pattern: ') + option.text,
        value: item.misconceptionTags?.find(t => t.optionId === option.id)?.misconceptionId ?? '',
        options: [{ value: '', label: ar ? 'غير مصنفة' : 'Unclassified' }, ...(d.misconceptions ?? []).filter(m => m.skillId === item.skillId).map(m => ({ value: m.id, label: ar ? m.nameAr || m.id : m.nameEn || m.id }))],
        change: misconceptionId => ({ ...d, items: [...rest, { ...item, misconceptionTags: [
          ...(item.misconceptionTags ?? []).filter(t => t.optionId !== option.id),
          ...(misconceptionId ? [{ optionId: option.id, misconceptionId }] : []),
        ] }] }) });
    }
    return [{ id: q.id, label: q.text, selected: !!item, controls, toggle: () => ({ ...d, items: item ? rest :
      [...rest, { id: q.id, difficulty: 2, skillId: options[0].id }] }) }];
  });
  const patternsValid = (d.misconceptions ?? []).every(m => m.nameAr.trim() && m.nameAr.length <= 100 && m.nameEn.trim() && m.nameEn.length <= 100 &&
    new Set(d.items.filter(i => i.skillId === m.skillId && i.misconceptionTags?.some(t => t.misconceptionId === m.id)).map(i => bank?.questions.find(q => q.id === i.id)?.text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''))).size >= 2);
  const valid = patternsValid && !!(cls && d.unitId && bank && d.targetIds.length && d.targetIds.length <= 20 && d.items.length &&
    d.items.length <= 100 && Number.isInteger(d.limit) && d.limit >= 1 && d.limit <= 50);
  return { fields, targets, questions, valid,
    targetLabel: ar ? 'المهارات المستهدفة (حتى ٢٠)' : 'Target skills (up to 20)',
    poolLabel: ar ? 'اختر أسئلة للوحدة ومهاراتها السابقة (حتى ١٠٠)' : 'Approve questions for the unit and prerequisites (up to 100)',
    guidance: ar ? 'اختر صفًا ووحدة وبنكًا ومهارات لها أسئلة اختيار أو صواب وخطأ. تغيير المهارات يعيد ضبط الاختيارات.'
      : 'Choose a class, unit, bank and skills with choice or true/false items. Changing targets clears approvals.',
    warning: valid && d.misconceptions?.length && d.items.length <= d.limit ? (ar ? 'خصص أسئلة أكثر من حد النشاط لتبقى أسئلة جديدة للتحقق من النمط.' : 'Approve more questions than the activity limit to leave fresh questions for pattern verification.') : valid && d.items.length < d.limit ? (ar ? 'عدد الأسئلة أقل من الحد. سينتهي النشاط مبكرًا.' : 'Fewer questions than the limit. This activity will finish early.') : '',
  };
}
