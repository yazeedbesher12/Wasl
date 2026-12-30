# Wasl graduation audit

Audited `Ahmad` at `033bbe401d1ed493f39c8470736d34370e866b42`. The workspace entered the audit with the same commit on local Ahmad, local main and their remote-tracking branches. Source paths in this report are under `Wasl/` unless stated otherwise. The current reports are at repository-root `docs/audit/`.

## الملخص التنفيذي

يمتلك «وصل» مساراً تعليمياً متكاملاً بالفعل. يمكن الدخول إلى الأدوار الخمسة، وإدارة المدارس والصفوف، ونشر الدروس والتقييمات، وتسليم أعمال الطلبة وتصحيحها وإتاحة النتائج لولي الأمر المرتبط بالطالب. أُعيد بناء تطبيق الويب وواجهة البرمجة من النسخة المتزامنة، وشُغّلت اختبارات فعلية في بيئات معزولة. ميّز التدقيق بين نجاح الويب، وتشغيل Expo داخل المتصفح، والتحقق من تطبيق Android على هاتف فعلي.

الأولوية قبل التسليم هي إعادة تجربة السيناريو الكامل على إعداد PostgreSQL وMinIO المخصص للعرض، ومراجعة بيانات الاعتماد الموجودة في نسخة تحقق قديمة محفوظة في Git، وإغلاق أعطال الاختبارات وتوثيق الإعداد. اختبارات الذكاء الاصطناعي تثبت مسار الخدمة وتبادل البيانات مع نموذج بديل، أما جودة الردود من المزود الحقيقي والتعرّف على النطق والإشعارات على الهاتف فتحتاج إلى تجربة مستقلة. يبيّن [تقرير التحقق](TEST_AND_VERIFICATION_REPORT.md) النتائج الحالية وأسباب عدم تنفيذ بعض الاختبارات.

## Architecture and repository map

```mermaid
flowchart LR
  Browser["Browser / five workspaces"] -->|"Same-origin requests + cookies"| Next["Next.js proxy"]
  Next -->|"JSON and private binaries / JWT"| Nest["NestJS API /api/v1"]
  App["Expo / Android, iOS, Web"] -->|"REST / bearer session"| Nest
  Shared["Shared TS contracts, API client, copy, demo models"] -.-> Next
  Shared -.-> App
  Shared -.-> Nest
  Nest -->|"Prisma and restricted roles"| PG[("PostgreSQL")]
  Nest -->|"S3 SDK and authorized file streams"| MinIO[("Private MinIO bucket")]
  Nest -->|"Service key / scoped lesson text"| AI["FastAPI / BM25 and prompt validation"]
  AI --> Anthropic["Anthropic Claude"]
  Nest -->|"Optional device delivery"| ExpoPush["Expo push service"]
  Nest -.->|"Development adapter"| Memory[("In-memory records and local test files")]
```

| Path | Stack and responsibility |
|---|---|
| `apps/api` | TypeScript, NestJS 11, Express, class-validator, Swagger, bcryptjs, JWT, Prisma 6.9, AWS SDK v3. API modules for auth, identity, health, multi-school foundation, file access, AI, academic records and learning support. Memory mode runs largely the same service layer with independent repositories. |
| `apps/web` | Next.js 15.5.29 App Router, React 19, TypeScript, Tailwind 4 and project CSS, Motion, Playwright. Server proxy requires same origin for writes, translates cookie state to bearer requests and passes through private file responses. The browser doesn't establish database or S3 connections. |
| `apps/mobile` | Expo SDK 58, React Native 0.88, React Native Web, Hermes Android export, Expo SecureStore, async storage, video, notifications, file system/sharing and speech recognition. Uses a state-driven navigation shell and direct API transport. EAS profiles describe internal preview APKs and production builds. |
| `apps/ai` | Python FastAPI, Pydantic, Uvicorn and Anthropic SDK. Internal service exposes health and four model jobs. Nest owns school scope, quotas and response mapping. |
| `packages/shared` | Compiled TS exports for typed DTOs, client, session transport, academic constants, locales and algorithms/presentation for selected features. An explicit offline/demo domain also ships here. |
| `infra/`, `compose.postgres-dev.yml`, `scripts/` | PostgreSQL 17 and MinIO development setup, role/bootstrap scripts, test and advisory commands. Production app deployment is documented only at design/configuration level. |
| `../.github/workflows` | PR, main and CI-branch workflows cover builds, typechecks, browser tours, AI, advisories, and disposable PostgreSQL. A push to Ahmad alone is outside the listed branch trigger. |
| `docs/`, `../.verification/` | Architecture, phase and acceptance documents, UML, runbooks. The root tracked snapshot is a stale app/dependency copy with 986 files. Its test results and code were excluded from the audit baseline. |

The embedded demo on web and the explicit Expo demo use fictional profiles and local data. They are distinct execution paths. School and teacher pages have dedicated shells plus some older generic workspace paths. Empty-results handlers, retries and state editors vary across shells. The old schools/subjects controller files only re-export the live foundation controllers and have no source consumers. Starter SVG assets, overlapping demo/connected routes and stale handoff references to placeholder mobile tabs or Expo Router are maintenance candidates. A full dead-code certification was outside the available verification; remove only after tracing imports and route links.

Recent changes at this commit include guided slope and ideal-spring experiments (`033bbe4`), mobile offline lesson packs (`16c3846`), English reading coach (`73dff80`), interactive lesson videos (`14c2986`), teacher-reviewed support groups (`9ce8775`), dependency patching (`d984ab2`), spaced review (`0501f77`), and misconception review (`95747f2`). The adaptive work was preceded by PostgreSQL CI/acceptance and AI-service HTTP integration from Ahmad, including `8e65feb` and `261e179`. These are already in the audited history.

## Backend and client integration

**V** implemented and verified for specific scenarios, **U** implemented but not verified at the stated layer, **P** partially implemented, **M** missing, **B** broken, **—** not applicable. All paths below are relative to `/api/v1`. The route appendix lists the individual declared methods. Global DTO validation rejects unexpected fields and projects safe errors. Common domain behaviors include 400 for malformed input, 401 for missing/invalid session, 403 for forbidden operations, 404 for unavailable scoped records, 409 for state conflicts, and 503 for dependencies when unavailable. Individual controllers vary.

| Module and routes | Behavior, storage and controls | Clients, status and gaps |
|---|---|---|
| Identity, `auth/*`, `me`, `me/profile` | Login, refresh rotation, revoke, membership switch, self-profile. User/membership, family and token data in PostgreSQL or Memory. Uses bcrypt, JWT guard, membership and family checks, and bounded auth rates. | **V** scoped sessions, web five roles and sampled native transport. **P** public account recovery, multi-replica behavior and operational identity lifecycle. |
| Schools, `admin/schools`, `admin/activity` | Platform-only listing, school create/edit/state, administrator provisioning and activity records. Platform DB role and school status checks. | **V** web provisioning and routing. **U** mobile admin breadth and complete activity-list behavior. |
| Directories, `users`, `memberships`, `users/import` | School admin account creation, list/detail, role grant/status changes and import preview/commit. Eligible member checks, projections and school criteria. | **V** sampled creation and role-state changes; **V** sampled CSV preview, rejection and import on web; **U** exhaustive import cases and mobile parity. Full account deletion/self-service recovery not established. |
| School academics, `academic-years`, `semesters`, `grades`, `sections`, `subjects` | Scoped list/detail/create/edit, year state, grade range, term boundaries, section relationships and DB uniqueness. | **V** web/admin foundation workflows; mobile can use shared records and forms; **U** exhaustive forms and date edge cases. |
| Teacher and student assignment, `section-subjects`, `enrollments`, `teacher/classes`, `student/classes` | Teacher/class binding, active student roster and context, filtered over school/year. Validates eligible teacher or student and matching relationships. | **V** roster, assignment and enrollment workflows; **U** exhaustive concurrent changes. |
| Guardians, `parent-links`, `parent/children` | Managed links, explicit verification, revocation and scoped child context. Guard/service and verified read paths filter records; only released results visible. | **V** child selection, pending/revoked restrictions and cross-school linked context in representative tests. |
| Content, `units`, `lessons`, `resources` | Read/create/edit, publish/archive status, resources of text/link/file types. Membership, class, publication state and scoped object association constrain access. | **V** web authoring and learner read/file flows. Mobile has connected lesson and resource screens. **U** newest presentation on all clients. |
| Questions, `question-banks`, `questions`, `student/questions` | Owner/subject bank access, authoring, options/payload validation and safe student projections. Separate staff DB scope protects answer keys. | **V** sampled selection, authoring and excluded correct answers. **U** editorial workflows across all devices. |
| Assessments and submissions, `assessments`, `submissions` | Assignments and exams share one state machine with publish/schedule, attempt draft/save/submit, manual/automatic scoring and release. Supports typed answers, points validation, conflict handling and staff/learner visibility. | **V** web lifecycle and Expo Web learner attempt, with representative private-file tests. There is no second independent assignment service. |
| Grades and performance, `me/grades`, `parent/children/:id/grades`, class reports | Released per-assessment results, gradebook and learning progress. `/grades` is academic grade levels. No inferred access to unreleased grades based on URL alone. | **V** release gating. **P** institution-wide analytics and formal report-card exports are absent or limited to summaries. |
| Attendance, `attendance`, learner/child support; scheduling, `timetable`, `schedule-check` | Teacher/staff recording with roster/date validation, student/parent read, class scheduling and conflict checks. Uses school calendar/time helpers and relational records. | **V** API and sampled web workflows. **B** separate attendance test entry currently has a loader issue. **U** native UX and exhaustive timezones. |
| Announcements, `announcements`; notifications, `notifications`, `devices` | Draft/edit/publish/archive, scoped recipients, unread counts/read markers, registered devices and optional Expo push. Tokens are managed per school. | **V** in-app flows. **U** physical push receipt, background behavior and production service credentials. |
| Discussions, `discussions` | Class threads and replies with author/class rules and moderation. | **V** sampled scoped API operations. **M** one-to-one messaging inbox, threaded DMs and family chat. |
| Files, `files`, `files/resolve`, `files/:id/content` | Multipart upload with byte/signature checks and admission control; records bind object to immutable school/resource or submission ownership. Authorized reads use scope and safe MIME/header handling. MinIO/S3 or local storage. | **V** API/browser memory/local file transmission and storage checks as stated in the test report. **U** native file/share and persistent joint staging setup. |
| Reporting and support, `school/academic-overview`, `skills`, `path-rules`, `catch-up-plans`, `support-alerts`, `interventions` | Scoped dashboard counts, lesson progress, skill mastery/evidence, prerequisite/path rules, missing-work plans and intervention tracking with parent summaries. Service-level authorization plus support repos and RLS. | **V** selected operations; **P** reporting is operational and learner scoped, with no configurable export/BI service. |
| Adaptive, `adaptive`, `review`, `support-groups` | Teacher-published pools, scoped diagnostics and practice, hints/coaching, evidence and teacher moderation. Versioned responses and current lesson authorization affect what can be shown. Spaced review advances on independent answers. Groups suggested from scoped data and assigned by teacher. | **V** selected memory/API and browser flows. **U** exhaustive learning validity, cold-start data, concurrency and feature rollout with real schools. |
| Interactive video / reading / experiments, `lessons/:id/video`, `lessons/:id/reading-coach`, `lessons/:id/experiment` | Teacher-authored checkpoint video, English passage, or parameterized lesson activity. Validates publication, scope, attempt/retry and gated remedial feedback. The experiment supports line slope and ideal springs. | **V** sampled in API test suites with limits in test report. **U** full web/mobile interaction, hardware playback and pronunciation-quality acceptance. |
| Offline packs, `lessons/:id/offline-pack` and `offline-packs/:id/sync` | Scoped published lesson/practice bundle; sync checks current entitlement, answer membership and duplicates/conflicts before merging. PostgreSQL stores per-student scoped state. | **P** mobile work/sync path and web download affordance. Device persistence, expiry/privacy and disrupted reconnect still require validation. |
| AI, `ai/status`, `ai/tutor/ask`, `ai/teacher/{questions,summary,rubric}` | Separate internal FastAPI HTTP client. Role/class rules, bounded request, quota and citation validation. | **V** fixture HTTP and Python tests. **U** live provider and school policy approval. Student tutor and web teacher tools are connected. |
| Health, `health`, `health/ready` | Public liveness plus database and object-store readiness. Memory serves same health endpoints with local adapter. | **V** memory smoke and isolated supplemental storage checks. **U** combined public serving environment. |

## PostgreSQL, migrations and storage

The schema uses PostgreSQL UUID identifiers, tenant-aware references and uniqueness constraints for identity, class assignments, enrollment, submissions, notification/device and recent learning features. Some cross-table integrity and verified read functions are SQL migration rules beyond the Prisma schema. Device, file and session records have separate lifetime concerns. Older records are protected through a mix of app constraints and database policies; not every conceptual school relationship is inferred from an index. See the relation/index appendix for declared schema inventory.

Twenty-four versioned migrations run from the baseline to the experiment tables. They add files and communications, identity/right boundaries, narrower access via verified scopes, assessment integrity, session families, support tables/activity, AI request logs and newer learning features. Runtime role split: authentication, platform, school/tenant, academic admin and assessment staff; migration credentials are separate. Restricted session context and database RLS complement service checks. Parent relationships are across users but the verified link carries the school scope and context. Newer features commonly store serialized attempt/configuration data under relational scope constraints. Migration tests and test-version differences are in the verification report.

The memory seed creates fictional test roles and two or more scopes, while Prisma developer and demo seeds use marker checks. The persistent seed scripts are distinct and the larger demo expects its own fixture files and storage. Current persistent user data, schema drift and fixture distribution were not inspected. The production file adapter requires a private S3-compatible bucket; seeded files and uploaded files are not public URLs. MinIO initialization and service-account/IAM configuration live in the Compose and infrastructure scripts. Storage smoke evidence is at adapter level unless marked otherwise.

## AI behavior and privacy

- The tutor obtains authorized published lessons from one class through Nest, then FastAPI normalizes Arabic, chunks text and ranks it using BM25. Document citation indices are checked and then mapped to lesson references. It can decline when support is insufficient. The configured default in source is `claude-opus-5-5`, overridable through `WASL_AI_MODEL`; no live entitlement or model acceptance check was made.
- The teacher jobs use prompts for question drafts compatible with bank operations, a lesson summary with key points/vocabulary, and leveled rubric drafts. Pydantic and service-side checks constrain shapes and totals. None of the drafts automatically changes school records. Useful for preparation after staff review.
- Adaptive coaching can use cited tutor help while maintaining a static lesson fallback and independent follow-up checks. Diagnostics, misconception prioritization, spaced review, remediation, progress analytics, support-group suggestions and experiments are largely rules/scoring, not model calls. Reading estimates compare recognized English text to the published passage; device recognition supplies the transcript for comparison. The database stores a structured report, including selected recognized words used to guide practice. This is a practice estimate.
- The service uses an internal API key; Nest disables the AI route with a service-unavailable response if not configured, enforces an allowance and records token usage. The Python and HTTP tests use fake model results while exercising validation, retrieval and error behavior. Scoped text and user input can reach Anthropic when enabled. See [risks](ISSUES_AND_RISKS.md) for provider retention, privacy and concurrency acceptance.

## Graduation readiness

| Criterion | Assessment tied to evidence |
|---|---|
| Core features and backend | Suitable for an isolated core workflow demonstration once the exact final test failures are addressed and rehearsed. Five-role browser authentication and the school-to-parent learning flow have current evidence. Data lifecycle, bulk operations and advanced education features are unevenly exercised. |
| Web and usability | Production build succeeds. Role shells have bilingual copy, logical direction and responsive rules. Sample desktop and phone verification is stronger than tablet, accessibility and recent panel coverage. |
| Mobile | Expo Web passed and Android JS export/prebuild succeeded. Debug APK packaging failed twice in this Windows environment at the native Worklets path. An installable artifact and physical-device evidence are pending. |
| AI | HTTP and model-double behavior support a controlled demonstration with fictional content. Live model behavior and cost, consent and disclosure requirements remain release gates if the provider is shown. |
| Security and persistence | Strong layered access-control design with current defensive tests. Resolve tracked fixture exposure and approve the exact public topology, restricted PostgreSQL and private bucket configuration. |
| Testing and documentation | Good module regression coverage and repeatable CI design, with a broader web test still failing to load and important environment-specific coverage gaps. Some handoff instructions reflect older milestones. |
| Deployment and demonstration | The isolated demo is substantially implemented. Public hosting, operational safeguards, native device acceptance and final five-role rehearsal are pending. See the [development roadmap](DEVELOPMENT_ROADMAP.md). |

## API route appendix

These operations are declared on the listed controllers. This index is an inventory, with functional status in the preceding tables. All paths below start at the Nest global prefix **/api/v1**.

| Controller base | Declared methods and relative paths | Source |
|---|---|---|
| `/ai` | `GET /status`, `POST /tutor/ask`, `POST /teacher/questions`, `POST /teacher/summary`, `POST /teacher/rubric` | [ai.module.ts](../../Wasl/apps/api/src/ai/ai.module.ts) |
| `/auth` | `POST /login`, `POST /refresh`, `POST /logout`, `POST /switch-school` | [auth.controller.ts](../../Wasl/apps/api/src/auth/auth.controller.ts) |
| `/files` | `POST /`, `GET /resolve`, `GET /:id`, `GET /:id/content` | [file.controller.ts](../../Wasl/apps/api/src/files/file.controller.ts) |
| `/adaptive` | `POST /:id/misconceptions/verify`, `POST /:id/misconceptions/review`, `POST /:id/explain`, `POST /:id/check`, `POST /:id/check/answer`, `GET /`, `GET /children/:child`, `POST /`, `POST /:id/start`, `POST /:id/help`, `POST /:id/answer` | [adaptive.controller.ts](../../Wasl/apps/api/src/foundation/adaptive.controller.ts) |
| `/assessments` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `PUT /:id/questions`, `POST /:id/publish`, `POST /:id/unpublish`, `POST /:id/close`, `POST /:id/start-grading`, `POST /:id/release`, `POST /:id/archive`, `GET /:id/submissions`, `GET /:id/submission`, `PUT /:id/submission`, `POST /:id/submit` | [assessment.controllers.ts](../../Wasl/apps/api/src/foundation/assessment.controllers.ts) |
| `/submissions` | `GET /:id`, `POST /:id/grade` | [assessment.controllers.ts](../../Wasl/apps/api/src/foundation/assessment.controllers.ts) |
| `/` | `GET /me/tasks`, `GET /me/grades`, `GET /parent/children/:id/grades` | [assessment.controllers.ts](../../Wasl/apps/api/src/foundation/assessment.controllers.ts) |
| `/announcements` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `POST /:id/publish`, `POST /:id/archive` | [communication.controllers.ts](../../Wasl/apps/api/src/foundation/communication.controllers.ts) |
| `/notifications` | `GET /`, `GET /unread-count`, `GET /:id`, `PATCH /:id/read`, `POST /read-all` | [communication.controllers.ts](../../Wasl/apps/api/src/foundation/communication.controllers.ts) |
| `/units` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` | [content.controllers.ts](../../Wasl/apps/api/src/foundation/content.controllers.ts) |
| `/lessons` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` | [content.controllers.ts](../../Wasl/apps/api/src/foundation/content.controllers.ts) |
| `/admin/schools` | `GET /`, `GET /:id`, `POST /`, `POST /:id/administrator`, `PATCH /:id` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/admin/activity` | `GET /` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/users` | `GET /`, `GET /:id`, `POST /` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/memberships` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/academic-years` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/semesters` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/grades` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/sections` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/subjects` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/section-subjects` | `GET /`, `GET /:id`, `GET /:id/roster`, `POST /`, `PATCH /:id` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/enrollments` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/parent-links` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/` | `GET /teacher/classes`, `GET /teacher/classes/:id/roster`, `GET /me/classes`, `GET /me/subjects`, `GET /school/academic-overview`, `PATCH /me/profile` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/parent/children` | `GET /`, `GET /:id/overview` | [controllers.ts](../../Wasl/apps/api/src/foundation/controllers.ts) |
| `/lessons/:id/experiment` | `GET /`, `POST /`, `POST /attempts` | [experiments.ts](../../Wasl/apps/api/src/foundation/experiments.ts) |
| `/lessons/:id/video` | `GET /`, `POST /`, `POST /answer`, `POST /finish` | [interactive-video.controller.ts](../../Wasl/apps/api/src/foundation/interactive-video.controller.ts) |
| `/resources` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` | [learning.controllers.ts](../../Wasl/apps/api/src/foundation/learning.controllers.ts) |
| `/question-banks` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `GET /:id/questions`, `POST /:id/questions` | [learning.controllers.ts](../../Wasl/apps/api/src/foundation/learning.controllers.ts) |
| `/questions` | `GET /:id`, `PATCH /:id` | [learning.controllers.ts](../../Wasl/apps/api/src/foundation/learning.controllers.ts) |
| `/student/questions` | `GET /`, `GET /:id` | [learning.controllers.ts](../../Wasl/apps/api/src/foundation/learning.controllers.ts) |
| `/` | `GET /lessons/:id/offline-pack`, `POST /lessons/:id/offline-pack`, `POST /offline-packs/:id/sync` | [offline-packs.ts](../../Wasl/apps/api/src/foundation/offline-packs.ts) |
| `/parent/children` | `GET /:id/learning`, `GET /:id/assessments/:assessmentId` | [parent-learning.controller.ts](../../Wasl/apps/api/src/foundation/parent-learning.controller.ts) |
| `/lessons/:id/reading-coach` | `GET /`, `POST /`, `POST /attempts` | [reading-coach.ts](../../Wasl/apps/api/src/foundation/reading-coach.ts) |
| `/review` | `GET /`, `GET /children/:id`, `POST /:id/start`, `POST /:id/help`, `POST /:id/answer` | [review.controller.ts](../../Wasl/apps/api/src/foundation/review.controller.ts) |
| `/support-groups` | `GET /mine`, `GET /:id`, `POST /:id/assign` | [support-groups.controller.ts](../../Wasl/apps/api/src/foundation/support-groups.controller.ts) |
| `/timetable` | `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/schedule-check` | `GET /` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/discussions` | `GET /`, `GET /:id`, `POST /`, `POST /:id/posts`, `POST /:id/lock` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/devices` | `POST /`, `POST /unregister` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/users/import` | `POST /` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/attendance` | `GET /`, `PUT /` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/me` | `GET /attendance`, `GET /progress`, `GET /skills`, `GET /learning-path`, `GET /catch-up-plans` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/lessons` | `PUT /:id/progress` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/teacher/classes` | `GET /:id/progress`, `GET /:id/skills` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/parent/children` | `GET /:id/timetable`, `GET /:id/attendance`, `GET /:id/skills`, `GET /:id/learning-path`, `GET /:id/catch-up-plans` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/skills` | `GET /`, `POST /`, `PATCH /:id` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/questions` | `GET /:id/skills`, `PUT /:id/skills` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/path-rules` | `GET /`, `POST /`, `PATCH /:id` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/catch-up-plans` | `GET /`, `POST /preview`, `POST /`, `PATCH /:id`, `PATCH /:id/items/:itemId` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/support-alerts` | `GET /`, `POST /scan`, `PATCH /:id` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/interventions` | `GET /`, `POST /`, `PATCH /:id` | [support.controllers.ts](../../Wasl/apps/api/src/foundation/support.controllers.ts) |
| `/health` | `GET /`, `GET /ready` | [health.controller.ts](../../Wasl/apps/api/src/health/health.controller.ts) |
| `/me` | `GET /` | [me.controller.ts](../../Wasl/apps/api/src/me/me.controller.ts) |

204 handler declarations in the source. Auth, role and resource restrictions apply per operation.

## Database model appendix

Relations below are owning-side Prisma relations, with local foreign-key fields where declared. Primary key is `id` unless the model row says otherwise. SQL migrations additionally define verified scope functions, policy rules, permissions, data checks and constraints. The source schema is [schema.prisma](../../Wasl/apps/api/prisma/schema.prisma).

| Model | Owning relations (target and local field) | Additional Prisma constraints and indexes |
|---|---|---|
| School | — | — |
| User | — | unique(email) |
| ActivityEvent | User (actorId); User (targetUserId); School (schoolId) | index(createdAt); index(schoolId, createdAt) |
| Membership | User (userId); School (schoolId) | unique(userId, schoolId, role); index(schoolId) |
| ParentStudentLink | User (parentId); User (studentId) | unique(parentId, studentId); index(schoolId) |
| SessionFamily | User (userId) | unique(id, userId) |
| RefreshToken | User (userId); SessionFamily (familyId, userId) | unique(tokenHash); index(userId); index(familyId, userId) |
| AcademicYear | School (schoolId) | unique(schoolId, name) |
| Semester | AcademicYear (academicYearId) | index(schoolId) |
| Grade | School (schoolId) | unique(schoolId, level) |
| Section | Grade (gradeId); AcademicYear (academicYearId) | unique(gradeId, academicYearId, name); index(schoolId) |
| Subject | School (schoolId) | index(schoolId) |
| SectionSubject | Section (sectionId); Subject (subjectId) | unique(sectionId, subjectId); index(schoolId); index(teacherId) |
| Enrollment | Section (sectionId) | unique(sectionId, studentId); index(schoolId); index(studentId) |
| Unit | SectionSubject (sectionSubjectId) | index(schoolId) |
| Lesson | Unit (unitId) | index(schoolId) |
| Resource | Lesson (lessonId) | index(schoolId) |
| QuestionBank | — | index(schoolId) |
| Question | QuestionBank (questionBankId) | index(schoolId) |
| QuestionOption | Question (questionId) | index(schoolId) |
| Assessment | SectionSubject (sectionSubjectId) | index(schoolId) |
| AssessmentQuestion | Assessment (assessmentId); Question (questionId) | id(assessmentId, questionId); index(schoolId) |
| Submission | Assessment (assessmentId) | unique(clientId); unique(assessmentId, studentId); index(schoolId) |
| Answer | Submission (submissionId); Question (questionId) | unique(submissionId, questionId); index(schoolId) |
| Announcement | — | index(schoolId) |
| Notification | — | index(schoolId); index(userId) |
| FileObject | School (schoolId); User (ownerId); Lesson (lessonId); Assessment (assessmentId) | unique(storageKey); index(schoolId); index(ownerId) |
| TimetableSlot | — | index(schoolId); index(sectionSubjectId) |
| Discussion | — | index(schoolId); index(sectionSubjectId) |
| DiscussionPost | Discussion (discussionId) | index(schoolId); index(discussionId) |
| Device | — | unique(schoolId, userId, token); index(schoolId); index(userId) |
| AttendanceRecord | — | unique(sectionSubjectId, studentId, date); index(schoolId); index(studentId) |
| LessonViewProgress | — | unique(lessonId, studentId); index(schoolId); index(studentId) |
| Skill | — | index(schoolId); index(subjectId) |
| SkillPrerequisite | — | id(skillId, prerequisiteId); index(schoolId) |
| QuestionSkill | — | id(questionId, skillId); index(schoolId); index(skillId) |
| SkillEvidence | — | index(schoolId); index(studentId); index(assessmentId) |
| PathRule | — | index(schoolId); index(sectionSubjectId) |
| CatchUpPlan | — | index(schoolId); index(studentId) |
| CatchUpItem | CatchUpPlan (planId) | index(schoolId); index(planId) |
| SupportAlert | — | unique(sectionSubjectId, studentId, kind, periodKey); index(schoolId); index(studentId) |
| InterventionPlan | — | index(schoolId); index(studentId) |
| AiRequest | — | index(schoolId, createdAt); index(userId, createdAt) |
| AdaptivePool | — | unique(schoolId, sectionSubjectId, id) |
| AdaptiveSession | — | unique(schoolId, sectionSubjectId, id); unique(poolId, studentId); index(schoolId, studentId) |
| MisconceptionReview | — | index(schoolId, sessionId, createdAt) |
| SpacedReviewState | — | unique(sectionSubjectId, studentId); index(schoolId, studentId) |
| SupportGroupAssignment | — | unique(sectionSubjectId, skillId, lessonId, studentId); index(schoolId, studentId) |
| VideoPublication | — | unique(schoolId, sectionSubjectId, id); index(schoolId, lessonId, createdAt) |
| VideoAttempt | — | unique(videoId, studentId); index(schoolId, studentId) |
| ReadingPassage | — | unique(schoolId, sectionSubjectId, id); index(schoolId, lessonId, createdAt) |
| ReadingAttempt | — | index(schoolId, studentId) |
| OfflinePack | — | unique(lessonId, poolId, studentId); index(schoolId, studentId) |
| LessonExperiment | — | unique(schoolId, sectionSubjectId, id); index(schoolId, lessonId, createdAt) |
| ExperimentAttempt | — | unique(experimentId, studentId); index(schoolId, studentId) |

55 models. Models with a scope column and no corresponding Prisma relation can still have SQL constraints or RLS. This table does not substitute for the migration SQL.


## SQL migration inventory

Companion index for relationships, explicit index names and checks declared in the versioned SQL. It groups common DDL declarations by physical table. The migration SQL is authoritative for compound expressions, referenced columns, delete actions, triggers, policy and role details. The preceding Prisma table also captures declared composite uniqueness and primary keys.

| Table | SQL foreign keys (local → target) | Explicit indexes and additional checks |
|---|---|---|
| academic_years | school_id → schools(id) | unique academic_years_school_id_name_key; unique academic_years_school_row_idx |
| activity_events | actor_id → users(id); school_id → schools(id); target_user_id → users(id) | activity_events_created_at_idx; activity_events_school_id_created_at_idx; inline check in 202612030001 |
| adaptive_pools | school_id, section_subject_id → public.section_subjects(school_id,id); school_id, unit_id → public.units(school_id,id) | inline check in 202612270001 |
| adaptive_sessions | school_id, section_subject_id, pool_id → public.adaptive_pools(school_id,section_subject_id,id) | adaptive_sessions_school_id_student_id_idx |
| ai_requests | school_id → public.schools(id) | ai_requests_school_id_created_at_idx; ai_requests_user_id_created_at_idx; inline check in 202612030002 |
| announcements | school_id, section_subject_id → public.section_subjects(school_id, id) | announcements_school_id_idx |
| answers | question_id → questions(id); submission_id → submissions(id) | answers_school_id_idx; unique answers_submission_id_question_id_key |
| assessment_questions | assessment_id → assessments(id); question_id → questions(id) | assessment_questions_school_id_idx |
| assessments | section_subject_id → section_subjects(id) | assessments_school_id_idx; unique assessments_school_row_idx |
| attendance_records | school_id, section_subject_id → public.section_subjects(school_id, id) | attendance_records_school_id_idx; attendance_records_student_id_idx; unique attendance_records_section_subject_id_student_id_date_key; inline check in 202612020001 |
| catch_up_items | plan_id → catch_up_plans(id); school_id, plan_id → public.catch_up_plans(school_id, id) | catch_up_items_plan_id_idx; catch_up_items_school_id_idx; inline check in 202612020001 |
| catch_up_plans | school_id, section_subject_id → public.section_subjects(school_id, id) | catch_up_plans_school_id_idx; catch_up_plans_student_id_idx; unique catch_up_plans_school_row_idx; inline check in 202612020001 |
| devices | school_id → public.schools(id) | devices_school_id_idx; devices_user_id_idx; unique devices_school_id_user_id_token_key; inline check in 202612020001 |
| discussion_posts | discussion_id → discussions(id); school_id, discussion_id → public.discussions(school_id, id) | discussion_posts_discussion_id_idx; discussion_posts_school_id_idx; inline check in 202612020001 |
| discussions | school_id, section_subject_id → public.section_subjects(school_id, id) | discussions_school_id_idx; discussions_section_subject_id_idx; unique discussions_school_row_idx; inline check in 202612020001 |
| enrollments | school_id, section_id → public.sections(school_id, id); section_id → sections(id) | enrollments_school_id_idx; enrollments_student_id_idx; unique enrollments_section_id_student_id_key |
| experiment_attempts | school_id, section_subject_id, experiment_id → public.lesson_experiments(school_id, section_subject_id, id); student_id → public.users(id) | experiment_attempts_school_id_student_id_idx |
| file_objects | assessment_id → assessments(id); lesson_id → lessons(id); owner_id → users(id); school_id → schools(id); school_id, lesson_id → public.lessons(school_id, id) | file_objects_owner_id_idx; file_objects_school_id_idx; unique file_objects_storage_key_key; file_objects_driver_check; file_objects_sha_check; file_objects_size_check; file_objects_target_check |
| grades | school_id → schools(id) | unique grades_school_id_level_key; unique grades_school_row_idx |
| intervention_plans | school_id, section_subject_id → public.section_subjects(school_id, id) | intervention_plans_school_id_idx; intervention_plans_student_id_idx; inline check in 202612020001 |
| lesson_experiments | school_id, lesson_id → public.lessons(school_id, id); school_id, section_subject_id → public.section_subjects(school_id, id) | lesson_experiments_school_id_lesson_id_created_at_idx; inline check in 202612300003 |
| lesson_view_progress | school_id, lesson_id → public.lessons(school_id, id) | lesson_view_progress_school_id_idx; lesson_view_progress_student_id_idx; unique lesson_view_progress_lesson_id_student_id_key; inline check in 202612020001 |
| lessons | school_id, unit_id → public.units(school_id, id); unit_id → units(id) | lessons_school_id_idx; unique lessons_school_row_idx |
| memberships | school_id → schools(id); user_id → users(id) | memberships_school_id_idx; unique memberships_user_id_school_id_role_key |
| misconception_reviews | reviewed_by → public.users(id); school_id, section_subject_id, session_id → public.adaptive_sessions(school_id, section_subject_id, id) | misconception_reviews_school_id_session_id_created_at_idx; inline check in 202612290001 |
| notifications | — | notifications_school_id_idx; notifications_user_id_idx |
| offline_packs | school_id, lesson_id → public.lessons(school_id, id); school_id, section_subject_id, pool_id → public.adaptive_pools(school_id, section_subject_id, id) | offline_packs_school_id_student_id_idx |
| parent_student_links | parent_id → users(id); school_id → public.schools(id); student_id → users(id) | parent_student_links_school_id_idx; unique parent_student_links_parent_id_student_id_key |
| path_rules | school_id, section_subject_id → public.section_subjects(school_id, id) | path_rules_school_id_idx; path_rules_section_subject_id_idx; inline check in 202612020001 |
| question_banks | school_id, subject_id → public.subjects(school_id, id) | question_banks_school_id_idx; unique question_banks_school_row_idx |
| question_options | question_id → questions(id); school_id, question_id → public.questions(school_id, id) | question_options_school_id_idx |
| question_skills | school_id, question_id → public.questions(school_id, id) | question_skills_school_id_idx; question_skills_skill_id_idx |
| questions | question_bank_id → question_banks(id); school_id, question_bank_id → public.question_banks(school_id, id) | questions_school_id_idx; unique questions_school_row_idx |
| reading_attempts | school_id, section_subject_id, passage_id → public.reading_passages(school_id, section_subject_id, id); student_id → public.users(id) | reading_attempts_school_id_student_id_idx |
| reading_passages | school_id, lesson_id → public.lessons(school_id, id); school_id, section_subject_id → public.section_subjects(school_id, id) | reading_passages_school_id_lesson_id_created_at_idx |
| refresh_tokens | family_id, user_id → public.session_families(id, user_id); user_id → users(id) | refresh_tokens_family_id_user_id_idx; refresh_tokens_user_id_idx; unique refresh_tokens_token_hash_key |
| resources | lesson_id → lessons(id); school_id, lesson_id → public.lessons(school_id, id) | resources_school_id_idx |
| section_subjects | school_id, section_id → public.sections(school_id, id); section_id → sections(id); subject_id → subjects(id) | section_subjects_school_id_idx; section_subjects_teacher_id_idx; unique section_subjects_school_row_idx; unique section_subjects_section_id_subject_id_key |
| sections | academic_year_id → academic_years(id); grade_id → grades(id); school_id, academic_year_id → public.academic_years(school_id, id) | sections_school_id_idx; unique sections_grade_id_academic_year_id_name_key; unique sections_school_row_idx |
| semesters | academic_year_id → academic_years(id); school_id, academic_year_id → public.academic_years(school_id, id) | semesters_school_id_idx |
| session_families | user_id → public.users(id) | — |
| skill_evidence | school_id, section_subject_id → public.section_subjects(school_id, id) | skill_evidence_assessment_id_idx; skill_evidence_school_id_idx; skill_evidence_student_id_idx; unique skill_evidence_assessment_student_skill_key; inline check in 202612020001 |
| skill_prerequisites | school_id, skill_id → public.skills(school_id, id) | skill_prerequisites_school_id_idx; inline check in 202612020001 |
| skills | school_id, subject_id → public.subjects(school_id, id) | skills_school_id_idx; skills_subject_id_idx; unique skills_school_row_idx; inline check in 202612020001 |
| spaced_review_states | school_id, section_subject_id → public.section_subjects(school_id,id); student_id → public.users(id) | spaced_review_states_school_id_student_id_idx |
| subjects | school_id → schools(id) | subjects_school_id_idx; unique subjects_school_row_idx |
| submissions | assessment_id → assessments(id) | submissions_school_id_idx; unique submissions_assessment_id_student_id_key; unique submissions_client_id_key |
| support_alerts | school_id, section_subject_id → public.section_subjects(school_id, id) | support_alerts_school_id_idx; support_alerts_student_id_idx; unique support_alerts_school_row_idx; unique support_alerts_section_subject_id_student_id_kind_period_ke_key; inline check in 202612020001 |
| support_group_assignments | created_by → public.users(id); school_id, lesson_id → public.lessons(school_id, id); school_id, section_subject_id → public.section_subjects(school_id, id); school_id, skill_id → public.skills(school_id, id); student_id → public.users(id) | support_group_assignment_student_idx |
| timetable_slots | school_id, section_subject_id → public.section_subjects(school_id, id) | timetable_slots_school_id_idx; timetable_slots_section_subject_id_idx; inline check in 202612020001 |
| units | school_id, section_subject_id → public.section_subjects(school_id, id); section_subject_id → section_subjects(id) | unique units_school_row_idx; units_school_id_idx |
| users | — | unique users_email_key |
| video_attempts | school_id, section_subject_id, video_id → public.video_publications(school_id, section_subject_id, id); student_id → public.users(id) | video_attempts_school_id_student_id_idx |
| video_publications | school_id, lesson_id → public.lessons(school_id, id); school_id, section_subject_id → public.section_subjects(school_id, id) | video_publications_school_id_lesson_id_created_at_idx |
| wasl_subject_scope.signing_key | — | inline check in 202611260003 |


## Direct package manifest inventory

Versions are constraints from the checked-in manifests. The pnpm lockfile specifies the resolved transitive graph; Python direct requirements are listed below.

| Package | Runtime dependency groups and development tooling |
|---|---|
| wasl | Development — `turbo@^2.5.4` |
| @wasl/api | Runtime — `@aws-sdk/client-s3@^3.1175.0`, `@nestjs/common@^11.1.3`, `@nestjs/config@^4.0.2`, `@nestjs/core@^11.1.3`, `@nestjs/jwt@^11.0.0`, `@nestjs/platform-express@^11.1.3`, `@nestjs/swagger@^11.4.8`, `@prisma/client@6.9.0`, `@wasl/shared@workspace:*`, `bcryptjs@^3.0.2`, `class-transformer@^0.5.1`, `class-validator@^0.14.2`, `reflect-metadata@^0.2.2`, `rxjs@^7.8.2`<br>Development — `@nestjs/cli@^11.0.7`, `@nestjs/testing@^11.1.3`, `@types/express@^5.0.3`, `@types/jest@^29.5.14`, `@types/multer@^2.3.0`, `@types/node@^22.15.30`, `@types/supertest@^6.0.3`, `jest@^29.7.0`, `prisma@6.9.0`, `supertest@^7.1.1`, `ts-jest@^29.3.4`, `ts-node@^10.9.2`, `typescript@^5.8.3` |
| @wasl/web | Runtime — `@wasl/shared@workspace:*`, `motion@^14.14.0`, `next@15.5.29`, `react@^19.3.0`, `react-dom@^19.3.0`<br>Development — `@eslint/eslintrc@^3`, `@tailwindcss/postcss@^4`, `@types/node@^20`, `@types/react@^19`, `@types/react-dom@^19`, `eslint@^9`, `eslint-config-next@15.5.29`, `playwright@1.62.1`, `tailwindcss@^4`, `typescript@^5` |
| @wasl/mobile | Runtime — `@expo/metro-runtime@~58.0.17`, `@react-native-async-storage/async-storage@2.2.0`, `@wasl/shared@workspace:*`, `expo@~58.0.22`, `expo-constants@~58.0.16`, `expo-document-picker@~58.0.4`, `expo-file-system@~58.0.13`, `expo-haptics@~58.0.8`, `expo-linear-gradient@~58.0.4`, `expo-notifications@~58.1.11`, `expo-secure-store@~58.0.3`, `expo-sharing@~58.0.22`, `expo-speech-recognition@^58.2.0`, `expo-status-bar@~58.0.4`, `expo-video@~58.0.14`, `react@19.3.0`, `react-dom@19.3.0`, `react-native@0.88.1`, `react-native-reanimated@4.7.1`, `react-native-safe-area-context@~5.11.1`, `react-native-web@~0.21.4`, `react-native-worklets@0.13.0`<br>Development — `@types/react@~19.3.0`, `typescript@~6.0.3` |
| @wasl/shared | Development — `typescript@^5.8.3` |
| AI requirements.txt | `anthropic==2.16.0`, `fastapi==0.165.1`, `pydantic==2.14.4`, `uvicorn[standard]==0.55.0` |
| AI requirements-dev.txt | `pytest==9.2.0`, `httpx==0.29.0` |
