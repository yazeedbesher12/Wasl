export interface ReadingPassage { id: string; text: string }
export interface ReadingAttempt {
  id: string;
  date: string;
  matched: number;
  total: number;
  extra: number;
  words: { word: string; heard?: string }[];
}
export interface ReadingCoachView {
  passage: ReadingPassage | null;
  attempts: ReadingAttempt[];
  attemptId?: string;
  learners?: { id: string; name: string; attempt: ReadingAttempt }[];
}

export function englishWords(text: string) {
  return [...text.normalize('NFKC').replace(/[‘’]/g, "'").matchAll(/[a-z]+(?:'[a-z]+)*/gi)].map(m => m[0].toLowerCase());
}

export function alignReading(expected: string[], heard: string[]): Omit<ReadingAttempt, 'id' | 'date'> {
  const cost = Array.from({ length: expected.length + 1 }, (_, i) =>
    Array.from({ length: heard.length + 1 }, (_, j) => !i || !j ? i + j : 0));
  for (let i = 1; i <= expected.length; i++) {
    for (let j = 1; j <= heard.length; j++) {
      cost[i][j] = Math.min(cost[i - 1][j] + 1, cost[i][j - 1] + 1,
        cost[i - 1][j - 1] + Number(expected[i - 1] !== heard[j - 1]));
    }
  }
  let matched = 0;
  let extra = 0;
  const words: ReadingAttempt['words'] = [];
  let i = expected.length, j = heard.length;
  while (i || j) {
    const same = i > 0 && j > 0 && expected[i - 1] === heard[j - 1];
    if (i && j && cost[i][j] === cost[i - 1][j - 1] + Number(!same)) {
      if (same) matched++;
      else words.push({ word: expected[i - 1], heard: heard[j - 1] });
      i--; j--;
    } else if (i && cost[i][j] === cost[i - 1][j] + 1) {
      words.push({ word: expected[i - 1] });
      i--;
    } else {
      extra++;
      j--;
    }
  }
  return { matched, total: expected.length, extra, words: words.reverse() };
}

export function readingCopy(ar: boolean) {
  return {
    title: ar ? 'مدرّب القراءة الإنجليزية' : 'English reading coach',
    passage: ar ? 'فقرة القراءة بالإنجليزية' : 'English reading passage',
    publish: ar ? 'انشر فقرة القراءة' : 'Publish reading passage',
    published: ar ? 'نُشرت فقرة القراءة.' : 'Reading passage published.',
    revision: ar ? 'نشر نص مختلف يبدأ سجلًا جديدًا للفقرة الجديدة.' : 'Publishing different text starts a separate history for the new passage.',
    read: ar ? 'ابدأ القراءة بصوت عالٍ' : 'Start reading aloud',
    stop: ar ? 'أوقف التسجيل' : 'Stop listening',
    retry: ar ? 'إعادة المحاولة' : 'Try again',
    error: ar ? 'تعذّر إتمام الطلب. تحقق من الميكروفون أو الاتصال وحاول مجددًا.' : 'Could not finish. Check your microphone or connection and try again.',
    unsupported: ar ? 'التعرّف الصوتي غير متاح هنا. جرّب Chrome أو Edge أو نسخة الموبايل.' : 'Speech recognition is unavailable here. Try Chrome, Edge or the mobile build.',
    privacy: ar ? 'التعرّف على الصوت يتم عبر خدمة جهازك وقد يتطلب اتصالًا. وصل يحفظ نتيجة مطابقة الكلمات للمراجعة.' : 'Your device speech service recognizes your reading and may require internet. Wasl saves word match results for review.',
    estimate: ar ? 'مطابقة الكلمات تقدير من التعرّف الصوتي ويمكن للمعلّم مراجعته.' : 'Word matching is a speech-recognition estimate that your teacher can review.',
    words: ar ? 'كلمات للتدرّب' : 'Words to practice',
    history: ar ? 'محاولاتك الأخيرة' : 'Recent attempts',
    review: ar ? 'آخر محاولة لكل طالب' : 'Latest attempt by student',
    match: ar ? 'كلمات مطابقة' : 'Words matched',
    say: ar ? 'تدرّب على هذه الكلمة' : 'Practice this word',
    heard: ar ? 'الكلمة التي سُمعت' : 'Recognized word',
    missing: ar ? 'لم تُلتقط' : 'Not captured',
    again: ar ? 'جرّب الكلمة مرة ثانية' : 'Try the word again',
  };
}
