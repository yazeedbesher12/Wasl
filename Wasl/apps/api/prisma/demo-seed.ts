/** Persistent, additive local demo data for the three reviewed web roles. */
import { Prisma, PrismaClient } from '@prisma/client';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { hash } from 'bcryptjs';

const marker = 'wasl-local-postgres17-development-v1';
const id = (n: number) => `de000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const main = id(1), practice = id(2), small = id(3), suspended = id(4);
const platformUser = id(100), admin = id(101), teacher = id(102);
const students = Array.from({ length: 8 }, (_, i) => id(104 + i));
const at = new Date();
const before = (days: number) => new Date(at.getTime() - days * 86400000);
const after = (days: number) => new Date(at.getTime() + days * 86400000);

function configuration() {
  const password = process.env.WASL_DEV_ADMIN_PASSWORD ?? '';
  const port = Number(process.env.WASL_DEV_POSTGRES_PORT ?? 55437);
  const target = new URL(process.env.MIGRATION_DATABASE_URL ?? '');
  if (process.env.NODE_ENV !== 'development' || process.env.WASL_DEV_DATABASE_MARKER !== marker ||
      !/^[a-f0-9]{48}$/.test(password) || !Number.isInteger(port) || [5432, 5433, 55436].includes(port) ||
      target.protocol !== 'postgresql:' || target.hostname !== '127.0.0.1' || Number(target.port) !== port ||
      target.pathname !== '/wasl_dev' || decodeURIComponent(target.username) !== 'wasl_migrate' ||
      !target.password || target.search !== '?schema=public' || target.hash ||
      process.env.WASL_FILE_STORAGE_DRIVER !== 's3' ||
      !/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.S3_ENDPOINT ?? '') ||
      process.env.S3_BUCKET !== 'wasl-local-private' || process.env.S3_FORCE_PATH_STYLE !== 'true' ||
      !/^[a-f0-9]{24}$/.test(process.env.S3_ACCESS_KEY_ID ?? '') ||
      !/^[a-f0-9]{48}$/.test(process.env.S3_SECRET_ACCESS_KEY ?? ''))
    throw new Error('Demo seed requires the marked local PostgreSQL and private MinIO configuration.');
  return { password, target: target.href };
}

async function objectBytes(client: S3Client, bucket: string, key: string): Promise<Buffer | null> {
  try {
    const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!response.Body) throw new Error('The demo object has no body.');
    return Buffer.from(await response.Body.transformToByteArray());
  } catch (error) {
    if (error instanceof Error && ['NoSuchKey', 'NotFound'].includes(error.name)) return null;
    throw error;
  }
}

async function ensureObject(client: S3Client, bucket: string, key: string, file: string) {
  const source = await readFile(resolve(__dirname, 'demo-fixtures', file));
  let stored = await objectBytes(client, bucket, key);
  if (!stored) {
    try {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: source,
        ContentType: 'text/plain', ContentLength: source.length, IfNoneMatch: '*' }));
    } catch (error) {
      if (!(error instanceof Error) || !['PreconditionFailed', 'ConditionalRequestConflict'].includes(error.name)) throw error;
    }
    stored = await objectBytes(client, bucket, key);
  }
  if (!stored?.equals(source)) throw new Error(`Existing demo object differs from its source: ${file}`);
  return { key, size: source.length, sha256: createHash('sha256').update(source).digest('hex') };
}

async function seed() {
  const { password, target } = configuration();
  const db = new PrismaClient({ datasources: { db: { url: target } } });
  const objects = new S3Client({ region: process.env.S3_REGION ?? 'us-east-1', endpoint: process.env.S3_ENDPOINT,
    forcePathStyle: true, credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! } });
  const bucket = process.env.S3_BUCKET!;
  try {
    const [identity] = await db.$queryRaw<{ valid: boolean }[]>`
      SELECT current_database() = 'wasl_dev' AND current_user = 'wasl_migrate'
        AND pg_get_userbyid(datdba) = current_user AND inet_server_port() = 5432
        AND current_setting('server_version_num')::int BETWEEN 170000 AND 179999
        AND shobj_description(oid, 'pg_database') = ${marker} AS valid
      FROM pg_database WHERE datname = current_database()`;
    if (!identity?.valid) throw new Error('Unexpected persistent development database identity.');

    const people: [number, string, string, string, string | null][] = [
      [100, 'demo.platform@wasl.local', 'ميساء أبو غوش', 'PLATFORM_ADMIN', null],
      [101, 'demo.school@wasl.local', 'هدى النجار', 'SCHOOL_ADMIN', main],
      [102, 'demo.teacher@wasl.local', 'سمر الخطيب', 'TEACHER', main],
      [103, 'demo.teacher2@wasl.local', 'عمر شاهين', 'TEACHER', main],
      [104, 'demo.student1@wasl.local', 'ليان الخطيب', 'STUDENT', main],
      [105, 'demo.student2@wasl.local', 'أحمد منصور', 'STUDENT', main],
      [106, 'demo.student3@wasl.local', 'نور الخطيب', 'STUDENT', main],
      [107, 'demo.student4@wasl.local', 'محمد عبد الهادي', 'STUDENT', main],
      [108, 'demo.student5@wasl.local', 'مريم زيدان', 'STUDENT', main],
      [109, 'demo.student6@wasl.local', 'يوسف عودة', 'STUDENT', main],
      [110, 'demo.student7@wasl.local', 'رنا البرغوثي', 'STUDENT', main],
      [111, 'demo.student8@wasl.local', 'كريم طه', 'STUDENT', main],
      [112, 'demo.parent1@wasl.local', 'نسرين الخطيب', 'PARENT', main],
      [113, 'demo.parent2@wasl.local', 'خالد منصور', 'PARENT', main],
      [114, 'demo.practice.admin@wasl.local', 'سلوى زيدان', 'SCHOOL_ADMIN', practice],
      [115, 'demo.small.admin@wasl.local', 'نبيل حماد', 'SCHOOL_ADMIN', small],
      [116, 'demo.suspended.admin@wasl.local', 'إياد شقير', 'SCHOOL_ADMIN', suspended],
      [117, 'demo.practice.teacher@wasl.local', 'رائد سلامة', 'TEACHER', practice],
      [118, 'demo.practice.student@wasl.local', 'تالا سلامة', 'STUDENT', practice],
      [119, 'demo.small.teacher@wasl.local', 'جمانة عبيد', 'TEACHER', small],
      [120, 'demo.small.student@wasl.local', 'علي عبيد', 'STUDENT', small],
      [121, 'demo.school.publisher@wasl.local', 'ريم الحداد', 'SCHOOL_ADMIN', main],
    ];
    for (const [number, email] of people) {
      const existing = await db.user.findUnique({ where: { email } });
      if (existing && existing.id !== id(number)) throw new Error(`Demo email belongs to a different identity: ${email}`);
    }

    const lessonFile = await ensureObject(objects, bucket,
      `schools/${main}/lessons/${id(510)}/files/${id(900)}.txt`, 'lesson-resource.txt');
    const answerFile = await ensureObject(objects, bucket,
      `schools/${main}/students/${students[0]}/files/${id(901)}.txt`, 'student-submission.txt');

    await db.$transaction(async tx => {
      const schools: Prisma.SchoolCreateManyInput[] = [
        { id: main, name: 'Olive Grove Model School', nameAr: 'مدرسة الزيتون النموذجية', locale: 'ar', active: true },
        { id: practice, name: 'Spring Practice School', nameAr: 'مدرسة الربيع التجريبية', locale: 'ar', active: true },
        { id: small, name: 'Carmel Primary School', nameAr: 'مدرسة الكرمل الأساسية', locale: 'ar', active: true },
        { id: suspended, name: 'Horizon Community School', nameAr: 'مدرسة الأفق المجتمعية', locale: 'ar', active: false },
      ];
      await tx.school.createMany({ data: schools, skipDuplicates: true });
      const passwordHash = await hash(password, 12);
      await tx.user.createMany({ data: people.map(([number, email, fullName]) =>
        ({ id: id(number), email, fullName, passwordHash, preferredLanguage: 'ar', active: true })), skipDuplicates: true });
      await tx.membership.createMany({ data: people.map(([number, , , role, schoolId]) =>
        ({ id: id(200 + number), userId: id(number), role: role as Prisma.MembershipCreateManyInput['role'], schoolId, active: true })), skipDuplicates: true });

      const yearStart = at.getUTCMonth() >= 6 ? at.getUTCFullYear() : at.getUTCFullYear() - 1;
      const date = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day));
      await tx.academicYear.createMany({ data: [
        { id: id(300), schoolId: main, name: `${yearStart}–${yearStart + 1}`, startDate: date(yearStart, 8, 1), endDate: date(yearStart + 1, 6, 30), archived: false },
        { id: id(301), schoolId: main, name: `${yearStart - 1}–${yearStart}`, startDate: date(yearStart - 1, 8, 1), endDate: date(yearStart, 6, 30), archived: true },
      ], skipDuplicates: true });
      await tx.semester.createMany({ data: [
        { id: id(310), schoolId: main, academicYearId: id(300), name: 'الفصل الأول', startDate: date(yearStart, 8, 1), endDate: date(yearStart + 1, 1, 31) },
        { id: id(311), schoolId: main, academicYearId: id(300), name: 'الفصل الثاني', startDate: date(yearStart + 1, 2, 1), endDate: date(yearStart + 1, 6, 30) },
        { id: id(312), schoolId: main, academicYearId: id(301), name: 'الفصل الأول', startDate: date(yearStart - 1, 8, 1), endDate: date(yearStart, 1, 31) },
      ], skipDuplicates: true });
      await tx.grade.createMany({ data: [
        { id: id(320), schoolId: main, name: 'الصف السابع', level: 7 },
        { id: id(321), schoolId: main, name: 'الصف الثامن', level: 8 },
      ], skipDuplicates: true });
      await tx.section.createMany({ data: [
        { id: id(330), schoolId: main, gradeId: id(320), academicYearId: id(300), name: 'أ' },
        { id: id(331), schoolId: main, gradeId: id(320), academicYearId: id(300), name: 'ب' },
        { id: id(332), schoolId: main, gradeId: id(321), academicYearId: id(300), name: 'أ' },
        { id: id(333), schoolId: main, gradeId: id(320), academicYearId: id(301), name: 'أ' },
      ], skipDuplicates: true });
      await tx.subject.createMany({ data: [
        { id: id(340), schoolId: main, nameAr: 'الرياضيات', nameEn: 'Mathematics', code: 'MATH7' },
        { id: id(341), schoolId: main, nameAr: 'اللغة العربية', nameEn: 'Arabic Language', code: 'ARAB7' },
        { id: id(342), schoolId: main, nameAr: 'العلوم والحياة', nameEn: 'Science and Life', code: 'SCI8' },
      ], skipDuplicates: true });
      await tx.sectionSubject.createMany({ data: [
        { id: id(350), schoolId: main, sectionId: id(330), subjectId: id(340), teacherId: teacher },
        { id: id(351), schoolId: main, sectionId: id(331), subjectId: id(340), teacherId: teacher },
        { id: id(352), schoolId: main, sectionId: id(330), subjectId: id(341), teacherId: teacher },
        { id: id(353), schoolId: main, sectionId: id(332), subjectId: id(342), teacherId: id(103) },
      ], skipDuplicates: true });
      await tx.enrollment.createMany({ data: [
        ...students.slice(0, 4).map((studentId, index) => ({ id: id(400 + index), schoolId: main, sectionId: id(330), studentId, status: 'ACTIVE' as const })),
        ...students.slice(4, 7).map((studentId, index) => ({ id: id(404 + index), schoolId: main, sectionId: id(331), studentId, status: 'ACTIVE' as const })),
        { id: id(407), schoolId: main, sectionId: id(332), studentId: students[7], status: 'ACTIVE' },
      ], skipDuplicates: true });
      await tx.parentStudentLink.createMany({ data: [
        { id: id(450), schoolId: main, parentId: id(112), studentId: students[0], status: 'VERIFIED', verifiedAt: before(12) },
        { id: id(451), schoolId: main, parentId: id(113), studentId: students[1], status: 'PENDING' },
        { id: id(452), schoolId: main, parentId: id(112), studentId: students[2], status: 'REJECTED' },
      ], skipDuplicates: true });

      await tx.unit.createMany({ data: [
        { id: id(500), schoolId: main, sectionSubjectId: id(350), title: 'الكسور والعمليات عليها', order: 1 },
        { id: id(501), schoolId: main, sectionSubjectId: id(351), title: 'الأعداد النسبية', order: 1 },
        { id: id(502), schoolId: main, sectionSubjectId: id(352), title: 'مهارات القراءة', order: 1 },
        { id: id(503), schoolId: main, sectionSubjectId: id(353), title: 'الكائنات الحية', order: 1 },
      ], skipDuplicates: true });
      await tx.lesson.createMany({ data: [
        { id: id(510), schoolId: main, unitId: id(500), title: 'جمع الكسور', body: 'كيف نوحد المقامات قبل جمع الكسور؟ اقرأ ورقة العمل ثم حل المثال.', order: 1, status: 'PUBLISHED', publishedAt: before(10) },
        { id: id(511), schoolId: main, unitId: id(500), title: 'طرح الكسور', body: 'مسودة درس قابلة للتحرير.', order: 2, status: 'DRAFT' },
        { id: id(512), schoolId: main, unitId: id(501), title: 'مقارنة الأعداد النسبية', body: 'أمثلة من الحياة اليومية.', order: 1, status: 'PUBLISHED', publishedAt: before(6) },
        { id: id(513), schoolId: main, unitId: id(502), title: 'قراءة النصوص القصيرة', body: 'اقرأ النص وحدد الفكرة الرئيسة.', order: 1, status: 'PUBLISHED', publishedAt: before(5) },
        { id: id(514), schoolId: main, unitId: id(503), title: 'الخلايا النباتية', body: 'مقدمة في بنية الخلية.', order: 1, status: 'PUBLISHED', publishedAt: before(4) },
      ], skipDuplicates: true });
      await tx.resource.createMany({ data: [
        { id: id(520), schoolId: main, lessonId: id(510), type: 'FILE', title: 'ورقة عمل الكسور', storageKey: lessonFile.key, offlineAllowed: true },
        { id: id(521), schoolId: main, lessonId: id(510), type: 'LINK', title: 'موقع وزارة التربية والتعليم', url: 'https://www.moe.edu.ps/', offlineAllowed: false },
      ], skipDuplicates: true });

      await tx.questionBank.createMany({ data: [
        { id: id(600), schoolId: main, subjectId: id(340), ownerId: teacher, name: 'بنك أسئلة الكسور' },
        { id: id(601), schoolId: main, subjectId: id(341), ownerId: teacher, name: 'بنك أسئلة القراءة' },
        { id: id(602), schoolId: main, subjectId: id(342), ownerId: id(103), name: 'بنك أسئلة العلوم' },
      ], skipDuplicates: true });
      await tx.question.createMany({ data: [
        { id: id(610), schoolId: main, questionBankId: id(600), type: 'MULTIPLE_CHOICE', text: 'ما ناتج ١/٢ + ١/٤؟', points: 2 },
        { id: id(611), schoolId: main, questionBankId: id(600), type: 'SHORT_ANSWER', text: 'اشرح طريقة توحيد المقامات.', points: 3 },
        { id: id(612), schoolId: main, questionBankId: id(600), type: 'FILE_UPLOAD', text: 'أرفق حل المسألة في ملف نصي.', points: 5 },
        { id: id(613), schoolId: main, questionBankId: id(600), type: 'TRUE_FALSE', text: '٣/٤ أكبر من ١/٢.', points: 1 },
        { id: id(614), schoolId: main, questionBankId: id(601), type: 'ESSAY', text: 'اكتب الفكرة الرئيسة للنص.', points: 5 },
        { id: id(615), schoolId: main, questionBankId: id(602), type: 'SHORT_ANSWER', text: 'ما وظيفة جدار الخلية؟', points: 3 },
      ], skipDuplicates: true });
      await tx.questionOption.createMany({ data: [
        { id: id(620), schoolId: main, questionId: id(610), text: '٣/٤', isCorrect: true },
        { id: id(621), schoolId: main, questionId: id(610), text: '٢/٦', isCorrect: false },
        { id: id(622), schoolId: main, questionId: id(610), text: '١/٨', isCorrect: false },
        { id: id(623), schoolId: main, questionId: id(613), text: 'صحيح', isCorrect: true },
        { id: id(624), schoolId: main, questionId: id(613), text: 'خطأ', isCorrect: false },
      ], skipDuplicates: true });
      await tx.assessment.createMany({ data: [
        { id: id(700), schoolId: main, sectionSubjectId: id(350), type: 'ASSIGNMENT', title: 'مسودة مراجعة الكسور', instructions: 'أضف الأسئلة ثم انشر الواجب.', status: 'DRAFT' },
        { id: id(701), schoolId: main, sectionSubjectId: id(351), type: 'ASSIGNMENT', title: 'واجب الأعداد النسبية المفتوح', instructions: 'حل الأسئلة قبل الموعد المحدد.', opensAt: before(1), dueAt: after(60), status: 'OPEN' },
        { id: id(702), schoolId: main, sectionSubjectId: id(350), type: 'ASSIGNMENT', title: 'تسليم ينتظر التصحيح', instructions: 'اقرأ الحل المرفق.', opensAt: before(14), dueAt: before(2), status: 'GRADING' },
        { id: id(703), schoolId: main, sectionSubjectId: id(350), type: 'EXAM', title: 'نتيجة مصححة تنتظر النشر', instructions: 'راجع العلامة ثم انشر النتائج.', opensAt: before(20), dueAt: before(5), status: 'GRADING' },
        { id: id(704), schoolId: main, sectionSubjectId: id(350), type: 'ASSIGNMENT', title: 'نتيجة منشورة في الكسور', instructions: 'نتيجة تجريبية منشورة.', opensAt: before(30), dueAt: before(15), status: 'RESULTS_RELEASED', resultsReleasedAt: before(10) },
      ], skipDuplicates: true });
      await tx.fileObject.createMany({ data: [
        { id: id(900), schoolId: main, ownerId: teacher, purpose: 'LESSON_RESOURCE', lessonId: id(510), storageKey: lessonFile.key, storageDriver: 's3', originalName: 'ورقة-عمل-الكسور.txt', contentType: 'text/plain', size: lessonFile.size, sha256: lessonFile.sha256 },
        { id: id(901), schoolId: main, ownerId: students[0], purpose: 'ASSESSMENT_ANSWER', assessmentId: id(702), storageKey: answerFile.key, storageDriver: 's3', originalName: 'حل-ليان-الكسور.txt', contentType: 'text/plain', size: answerFile.size, sha256: answerFile.sha256 },
      ], skipDuplicates: true });
      await tx.assessmentQuestion.createMany({ data: [
        { schoolId: main, assessmentId: id(700), questionId: id(610), order: 0 },
        { schoolId: main, assessmentId: id(701), questionId: id(610), order: 0 },
        { schoolId: main, assessmentId: id(701), questionId: id(611), order: 1 },
        { schoolId: main, assessmentId: id(702), questionId: id(612), order: 0 },
        { schoolId: main, assessmentId: id(703), questionId: id(610), order: 0 },
        { schoolId: main, assessmentId: id(704), questionId: id(611), order: 0 },
      ], skipDuplicates: true });
      await tx.submission.createMany({ data: [
        { id: id(800), schoolId: main, assessmentId: id(702), studentId: students[0], status: 'SUBMITTED', submittedAt: before(3) },
        { id: id(801), schoolId: main, assessmentId: id(703), studentId: students[1], status: 'GRADED', submittedAt: before(6), score: 2, feedback: 'حل صحيح، أحسنت.', gradedAt: before(4) },
        { id: id(802), schoolId: main, assessmentId: id(704), studentId: students[2], status: 'GRADED', submittedAt: before(16), score: 3, feedback: 'شرح واضح ومنظم.', gradedAt: before(12) },
      ], skipDuplicates: true });
      await tx.answer.createMany({ data: [
        { id: id(810), schoolId: main, submissionId: id(800), questionId: id(612), fileKey: answerFile.key },
        { id: id(811), schoolId: main, submissionId: id(801), questionId: id(610), response: id(620), score: 2 },
        { id: id(812), schoolId: main, submissionId: id(802), questionId: id(611), response: 'أحول الكسور إلى مقام مشترك ثم أجمع البسطين.', score: 3 },
      ], skipDuplicates: true });

      await tx.announcement.createMany({ data: [
        { id: id(850), schoolId: main, authorId: admin, title: 'موعد لقاء أولياء الأمور', body: 'يرجى متابعة رسائل المدرسة لمعرفة موعد اللقاء القادم.', status: 'PUBLISHED', publishedAt: before(2) },
        { id: id(851), schoolId: main, authorId: admin, title: 'مسودة نشاط المكتبة', body: 'تفاصيل النشاط قيد الإعداد.', status: 'DRAFT' },
        { id: id(852), schoolId: main, authorId: teacher, sectionSubjectId: id(350), title: 'مراجعة الكسور للشعبة أ', body: 'ورقة العمل متاحة في درس جمع الكسور.', status: 'PUBLISHED', publishedAt: before(1) },
        { id: id(853), schoolId: main, authorId: teacher, sectionSubjectId: id(351), title: 'مسودة إرشادات الشعبة ب', body: 'رسالة تجريبية قابلة للتحرير.', status: 'DRAFT' },
        { id: id(854), schoolId: main, authorId: id(121), title: 'برنامج اللقاءات المدرسية', body: 'سيُنشر جدول اللقاءات في لوحة الإعلانات المدرسية.', status: 'PUBLISHED', publishedAt: before(3) },
        { id: id(855), schoolId: main, authorId: id(121), title: 'تذكير بفعاليات المكتبة', body: 'أهلاً بمشاركة الطلبة في أنشطة القراءة.', status: 'PUBLISHED', publishedAt: before(8) },
      ], skipDuplicates: true });
      await tx.notification.createMany({ data: [
        { id: id(950), schoolId: main, userId: admin, type: 'ANNOUNCEMENT_PUBLISHED', payload: { entityId: id(854), sectionSubjectId: null } },
        { id: id(951), schoolId: main, userId: admin, type: 'ANNOUNCEMENT_PUBLISHED', payload: { entityId: id(855), sectionSubjectId: null }, readAt: before(1) },
        { id: id(952), schoolId: main, userId: teacher, type: 'ANNOUNCEMENT_PUBLISHED', payload: { entityId: id(854), sectionSubjectId: null } },
        { id: id(953), schoolId: main, userId: teacher, type: 'SUBMISSION_RECEIVED', payload: { entityId: id(800), sectionSubjectId: id(350), studentId: students[0] }, readAt: before(1) },
        { id: id(954), schoolId: main, userId: students[2], type: 'RESULTS_RELEASED', payload: { entityId: id(704), sectionSubjectId: id(350), studentId: students[2] } },
      ], skipDuplicates: true });
      // Reconcile only the three demo-owned notices from the initial local
      // fixture. Keep their read state, and never touch an unrelated row.
      for (const [notice, recipient, announcement] of [
        [950, admin, 854], [951, admin, 855], [952, teacher, 854],
      ] as const) await tx.notification.updateMany({
        where: { id: id(notice), schoolId: main, userId: recipient, type: 'ANNOUNCEMENT_PUBLISHED' },
        data: { payload: { entityId: id(announcement), sectionSubjectId: null } },
      });
    }, { timeout: 120000 });
    console.log('Three-role demo data is ready; existing rows and object bytes were preserved.');
  } finally { objects.destroy(); await db.$disconnect(); }
}

void seed().catch(error => { console.error(error instanceof Error ? error.message : 'Demo seed failed.'); process.exitCode = 1; });
