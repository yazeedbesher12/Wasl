export interface VideoQuestion {
  prompt: string;
  options: string[];
  correct: number;
}

export interface VideoCheckpoint {
  second: number;
  question: VideoQuestion;
  explanation: string;
  clipUrl?: string;
  practice: VideoQuestion;
}

export interface VideoSetup {
  url: string;
  checkpoints: VideoCheckpoint[];
}

export interface VideoState {
  version: string;
  url: string;
  resumeAt: number;
  complete: boolean;
  answered: number;
  correct: number;
  total: number;
  point?: {
    index: number;
    second: number;
    stage: 'question' | 'practice';
    question: Omit<VideoQuestion, 'correct'>;
    explanation?: string;
    clipUrl?: string;
  };
  feedback?: { second: number; correct: boolean; practice: boolean };
}

export interface TeacherVideo {
  setup?: VideoSetup;
  points: { second: number; answered: number; correct: number; practiceAnswered: number; practiceCorrect: number }[];
  learners: { id: string; name: string; complete: boolean; answered: number; correct: number }[];
}

export function videoCopy(ar: boolean) {
  return {
    title: ar ? 'فيديو تفاعلي' : 'Interactive video',
    url: ar ? 'رابط مباشر لفيديو MP4 عبر HTTPS' : 'Direct HTTPS link to an MP4 video',
    second: ar ? 'وقت التوقف بالثواني' : 'Pause time in seconds',
    prompt: ar ? 'نص السؤال' : 'Question',
    choice: ar ? 'الخيار' : 'Option',
    right: ar ? 'الإجابة الصحيحة' : 'Correct answer',
    explanation: ar ? 'شرح يظهر بعد إجابة خاطئة' : 'Explanation after an incorrect answer',
    clip: ar ? 'رابط MP4 توضيحي (اختياري)' : 'Explanation clip URL (optional MP4)',
    practice: ar ? 'تمرين إضافي' : 'Follow-up exercise',
    add: ar ? 'أضف نقطة فحص' : 'Add checkpoint',
    remove: ar ? 'احذف النقطة' : 'Remove checkpoint',
    save: ar ? 'انشر الفيديو التفاعلي' : 'Publish interactive video',
    editNotice: ar ? 'نشر تعديل يبدأ نسخة جديدة من الفيديو وملخّص نتائج جديد.' : 'Publishing changes starts a new video version and results summary.',
    saved: ar ? 'تم نشر الفيديو.' : 'Video published.',
    failure: ar ? 'تعذّر إتمام الطلب. افحص الرابط والحقول، أو أعد تحميل الدرس.' : 'Could not finish the request. Check the URL and fields, or reload the lesson.',
    mediaError: ar ? 'تعذّر تشغيل الفيديو. تحقق من الرابط أو أعد المحاولة.' : 'Video could not play. Check the link or try again.',
    durationError: ar ? 'توجد نقطة فحص بعد نهاية الفيديو. اطلب من المعلّم مراجعة توقيتها.' : 'A checkpoint falls beyond the video duration. Ask your teacher to check its timing.',
    continue: ar ? 'تابع الفيديو' : 'Continue video',
    correct: ar ? 'إجابة صحيحة' : 'Correct',
    incorrect: ar ? 'الإجابة غير صحيحة. راجع الشرح.' : 'Incorrect. Review the explanation.',
    practiceIncorrect: ar ? 'التمرين غير صحيح. يمكنك مراجعة المقطع قبل المتابعة.' : 'Incorrect. You can review the clip before continuing.',
    complete: ar ? 'اكتمل الفيديو' : 'Video completed',
    progress: ar ? 'نقاط الفحص المجاب عنها' : 'Checkpoints answered',
    report: ar ? 'نتائج الفهم والمشاهدة' : 'Understanding and playback results',
    initial: ar ? 'السؤال الأول' : 'Initial question',
    viewed: ar ? 'أكمل الفيديو' : 'Finished video',
    notViewed: ar ? 'قيد المتابعة' : 'In progress',
    expand: ar ? 'إعدادات الفيديو ونتائجه' : 'Video setup and results',
    reload: ar ? 'أعد تحميل الفيديو' : 'Reload video',
    start: ar ? 'ابدأ المشاهدة' : 'Start watching',
  };
}

export function newVideoCheckpoint(second = 30): VideoCheckpoint {
  const question = (): VideoQuestion => ({ prompt: '', options: ['', '', ''], correct: 0 });
  return { second, question: question(), practice: question(), explanation: '' };
}

export function videoReady(setup: VideoSetup) {
  return !!setup.url.trim() && setup.checkpoints.length > 0
    && new Set(setup.checkpoints.map(p => p.second)).size === setup.checkpoints.length
    && setup.checkpoints.every(p => Number.isInteger(p.second) && p.second > 0 && p.second <= 14400
      && !!p.explanation.trim() && [p.question, p.practice].every(q => !!q.prompt.trim() && q.options.every(o => !!o.trim())));
}
