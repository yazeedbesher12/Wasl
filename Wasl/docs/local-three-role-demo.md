# عرض وصل المحلي للأدوار الثلاثة

بيانات خيالية لمراجعة واجهات مدير المنصة، ومدير المدرسة، والمعلّم. يستعمل
الأمر قاعدة PostgreSQL المحلية المعلّمة في `.env.postgres.local` ومستودع
MinIO الخاص بها. تُنشأ السجلات بمعرّفات ثابتة؛ وإعادة التشغيل لا تضيف نسخاً
أخرى ولا تعيد حالات السجلات التي غيّرها المراجع. لا يمسّ الأمر السجلات
الأخرى أو كلمات مرورها أو ملفات MinIO الأخرى.

افتح PowerShell من `D:\SOFTWARE PROJECT\Wasl\Wasl`:

```powershell
npx --yes pnpm@10.28.0 db:dev:up
npx --yes pnpm@10.28.0 storage:dev:up
npx --yes pnpm@10.28.0 db:demo:seed
```

إذا كانت قاعدة محلية جديدة لم تُجهّز بعد، شغّل
`npx --yes pnpm@10.28.0 db:dev:bootstrap` قبل أمر البيانات التجريبية.
افتح نافذتي PowerShell منفصلتين، من المجلد نفسه:

```powershell
npx --yes pnpm@10.28.0 db:dev:api
```

```powershell
npx --yes pnpm@10.28.0 --filter @wasl/web dev
```

العنوان: `http://localhost:3000/login`. حسابات العرض الثلاثة تستعمل كلمة
المرور المحلية `WASL_DEV_ADMIN_PASSWORD` الموجودة سابقاً في
`.env.postgres.local`. لنسخها إلى الحافظة من دون طباعتها في الطرفية:

```powershell
((Get-Content .env.postgres.local | Where-Object { $_ -match '^WASL_DEV_ADMIN_PASSWORD=' } | Select-Object -First 1) -split '=', 2)[1] | Set-Clipboard
```

| الدور | البريد | أولى الصفحات |
| --- | --- | --- |
| مدير المنصة | `demo.platform@wasl.local` | `/admin`، `/admin/schools` |
| مدير المدرسة | `demo.school@wasl.local` | `/school/dashboard`، `/school/links` |
| المعلّم | `demo.teacher@wasl.local` | `/teacher/dashboard`، `/teacher/classes`، `/teacher/assessments` |

المدرسة الرئيسة «مدرسة الزيتون النموذجية». استعمل «مدرسة الربيع التجريبية»
لتجربة الإيقاف وإعادة التنشيط، حتى تبقى المدرسة الرئيسة متاحة. في المدرسة
الرئيسة رابط ولي أمر معلّق جاهز للتوثيق، وإعلان مسودة جاهز للنشر. لدى المعلّم
تسليم «تسليم ينتظر التصحيح» جاهز للتصحيح، وتقييم «نتيجة مصححة تنتظر النشر»
جاهز لنشر النتائج. الواجب المفتوح صالح حتى ٦٠ يوماً من أول تشغيل للبذرة.
إذا انتهت نافذته لاحقاً، غيّر موعده من الواجهة وفق القواعد الحالية؛ البذرة
لا تعيد كتابة تعديلات المراجع.

للتحقق من القراءة والتنزيل بعد تشغيل الخادمين:

```powershell
npx --yes pnpm@10.28.0 --filter @wasl/web test:demo
```

هذا الفحص يفتح واجهات الأدوار الثلاثة بتسجيل الدخول المعتاد، ويقارن بايتات
تنزيل مادة الدرس ومرفق تسليم الطالبة بملفي المصدر في
`apps/api/prisma/demo-fixtures`. الصور في `.verification/local-demo`، وهو
مجلد مستثنى من Git. الفحص للقراءة فقط، ولا ينفّذ إجراءات التعليق أو النشر
أو التصحيح حتى تبقى سجلات التجربة جاهزة للمراجعة اليدوية.
