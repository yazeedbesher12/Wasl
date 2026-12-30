export const EXPERIMENTS = ['line', 'spring'] as const;
export type ExperimentKind = typeof EXPERIMENTS[number];
export interface ExperimentDefinition { id: string; kind: ExperimentKind; instruction: string }
export interface ExperimentSetting { input: number; factor: number }
export interface ExperimentSubmission { experimentId: string; prediction: number; observations: ExperimentSetting[]; explanation: string }
export interface ExperimentResult extends ExperimentSubmission {
  values: number[];
  reference: number;
}
export interface ExperimentView {
  experiment: ExperimentDefinition | null;
  result?: ExperimentResult;
  learners?: { id: string; name: string; result: ExperimentResult }[];
}

export const EXPERIMENT_REFERENCE: ExperimentSetting = { input: 4, factor: 2 };
export function experimentValue(kind: ExperimentKind, { input, factor }: ExperimentSetting) {
  return kind === 'line' ? factor * input + 1 : input / factor;
}
export function experimentCopy(kind: ExperimentKind, ar: boolean) {
  return kind === 'line' ? {
    name: ar ? 'ميل المستقيم' : 'Slope of a line',
    formula: 'y = mx + 1',
    input: 'x',
    factor: ar ? 'الميل m' : 'Slope m',
    output: 'y',
  } : {
    name: ar ? 'استطالة نابض مثالي' : 'Extension of an ideal spring',
    formula: 'F = k × ΔL',
    input: ar ? 'القوة (نيوتن)' : 'Force (N)',
    factor: ar ? 'ثابت النابض (نيوتن/سم)' : 'Spring constant (N/cm)',
    output: ar ? 'الاستطالة (سم)' : 'Extension (cm)',
  };
}
export function labCopy(ar: boolean) {
  return {
    title: ar ? 'تجربة داخل الدرس' : 'Lesson experiment',
    template: ar ? 'نوع التجربة' : 'Experiment template',
    instruction: ar ? 'تعليمات المعلّم (اختياري)' : 'Teacher instructions (optional)',
    publish: ar ? 'انشر التجربة' : 'Publish experiment',
    published: ar ? 'نُشرت التجربة.' : 'Experiment published.',
    version: ar ? 'نشر تجربة مختلفة يبدأ سجلًا جديدًا.' : 'Publishing a different experiment starts a new results list.',
    predict: ar ? 'توقّع الناتج قبل تغيير القيم' : 'Predict the result before changing the values',
    lock: ar ? 'احفظ توقّعي وابدأ التجربة' : 'Keep my prediction and start',
    record: ar ? 'سجّل هذه الملاحظة' : 'Record this observation',
    duplicate: ar ? 'غيّر قيمة وسجّل ملاحظة مختلفة.' : 'Change a value to record a different observation.',
    explain: ar ? 'فسّر شو تغيّر وليش، بالاستناد لملاحظتين مختلفتين.' : 'Explain what changed and why using two different observations.',
    submit: ar ? 'سلّم التجربة' : 'Submit experiment',
    prediction: ar ? 'التوقّع' : 'Prediction',
    reference: ar ? 'نتيجة القيم الأولية' : 'Result for the initial values',
    observations: ar ? 'الملاحظات' : 'Observations',
    results: ar ? 'تسليمات الطلاب' : 'Student submissions',
    error: ar ? 'تعذّر إتمام الطلب. أعد تحميل الدرس أو تحقق من القيم.' : 'Could not finish. Reload the lesson or check the values.',
    submitted: ar ? 'تم تسليم التجربة.' : 'Experiment submitted.',
  };
}

export function experimentPlot(kind: ExperimentKind, setting: ExperimentSetting, width: number, height: number) {
  const left = 32, top = 12, right = width - 12, bottom = height - 24;
  const max = kind === 'line' ? 55 : 10;
  const point = (input: number) => ({
    x: left + input / 10 * (right - left),
    y: bottom - experimentValue(kind, { ...setting, input }) / max * (bottom - top),
  });
  const origin = point(0), end = point(10);
  return { left, top, right, bottom, origin, end, current: point(setting.input), max };
}

export const experimentNumber = (value: number) => String(Number(value.toFixed(3)));
