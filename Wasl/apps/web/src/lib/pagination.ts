import { formatSchoolNumber, type Locale } from '@wasl/shared';

/** Shared result summary. Empty pages never display an inverted or nonexistent range. */
export function countSummary(locale: Locale, total: number, first: number, last: number) {
  const number = (n: number) => formatSchoolNumber(locale, n);
  if (!total || first < 1 || last < first) return locale === 'ar' ? 'لا نتائج' : 'No results';
  if (locale === 'en') return `${number(first)}–${number(last)} of ${number(total)} ${total === 1 ? 'result' : 'results'}`;
  if (total === 1) return 'نتيجة واحدة';
  if (total === 2 && first === 1 && last === 2) return 'نتيجتان';
  const unit = total >= 3 && total <= 10 ? 'نتائج' : 'نتيجة';
  return `عرض ${number(first)}–${number(last)} من ${number(total)} ${unit}`;
}
