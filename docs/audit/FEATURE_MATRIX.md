# Feature matrix

**V** implemented and verified for the cited scenario, **U** implemented but not verified at the stated layer, **P** partially implemented, **M** missing, **B** broken, **—** not applicable. A pass for API behavior or Expo Web does not establish browser or hardware parity. For command outcomes and limits see the [verification report](TEST_AND_VERIFICATION_REPORT.md).

| Workflow | Platform admin | School admin | Teacher | Student | Parent |
|---|---|---|---|---|---|
| Connected web sign-in and role routing | V | V | V | V | V |
| Mobile connected role entry | U | U | V in Expo Web | V in Expo Web | V in Expo Web |
| School onboarding, status and administrator provisioning | V | — | — | — | — |
| Platform activity log and account preferences | U for exhaustive filters and pagination | — | — | — | — |
| People, membership, assignments and enrollment | — | V on web | V class roster | U own academic context beyond sampled class | — |
| Academic year, semester, grade, section, subject administration | — | V on web | V class context | V class context | V verified child class context |
| Parent link verification and child switching | — | V | — | — | V |
| Units, lessons and resources | — | U through legacy connected routes | V author and publish | V published view/download | V verified child view |
| Assessments and question banks | — | U broader management | V author/publish | V permitted questions and attempt | V released child result |
| Assignment draft, final submission and receipt | — | — | V review | V | U child summary beyond release case |
| Manual grading and explicit release | — | U scoped staff inspection | V | V released read | V released read |
| Attendance and timetable | — | V sampled web workflows | V sampled scoped web workflows | V sampled learning-support reads | V sample child reads |
| Discussion threads, posts, moderation | — | V sampled permissions, U complete UI | V sampled scoped operations | V sampled scoped operations | — |
| Announcements / in-app notifications | — | V | V | V | V sampled role-scoped delivery; U full parent UI |
| Device notifications | — | U native | U native | U native | U native |
| Catch-up, alerts, interventions, mastery and paths | — | V sampled scope, U full UI | V sampled scope, U full UI | V sampled scope | V linked child summary |
| Adaptive diagnostics, coaching/fallback and misconception review | — | — | V sampled publication and review | V sampled diagnostic and verification | V sampled safe summary |
| Spaced review and support-group follow-up | — | — | V scoped visibility and group API | V sampled review and assignment API | V selected child summaries, — group administration |
| Lesson video checkpoints, reading coach and experiments | — | — | V API behavior, U complete interactive UI | V API behavior, U native playback/mic | — |
| Download lesson for offline completion | — | — | — | P web can download/preview, mobile has offline work and sync; hardware not exercised | — |
| AI tutor and teacher drafting | — | — | P service path and question drafts tested with model double | P service path and citations tested with model double | — |
| Direct messages or report-card exports | — | M where required | M where required | M where required | M where required |

## Web pages and workflow coverage

| Role and entry | Pages and subflows | Design and verification observations |
|---|---|---|
| Platform / `/admin` | Dashboard, schools list, create/detail/edit school, provision administrator and change status, activity log and account settings (`/admin/profile` redirects to `/admin/settings`). | Dedicated platform shell. Uses the connected API for management. Filter and activity coverage is selective. Native mobile lacks the full event-log and settings navigation surfaces. |
| School / `/school` | Dashboard, teacher/student/parent directories, school memberships, enrollment, parent links, teaching assignments, academic hub with years/semesters/grades/sections/subjects, timetable, attendance, skills, alerts, discussions, announcements, notifications, bulk import, profile. Legacy connected material/assessment pages have separate entry points. | Dedicated school shell with breadcrumb, drawer, lists and scoped editors. Representative create/edit/archive, role state, roster and parent-link interactions are covered by browser or API tests. Deletion is generally a domain transition rather than arbitrary CRUD. Browser smoke exercised CSV preview, rejecting invalid data, and importing a fictional fixture. Broader import boundaries and nullable/empty states still need acceptance. |
| Teacher / `/teacher` | Dashboard, classes and roster, timetable, units, lessons and resources, banks/questions, assessments, submissions, gradebook, attendance, skills, paths, catch-up, alerts, discussions, announcements, notifications, AI tools and profile. Video, experiment, reading passages and other learning support appear within lesson or support detail. | Dedicated teacher shell with contextual list/form navigation and draft/publish controls. Browser covers authoring and results lifecycle. Interaction density, Arabic labels, scheduling edge cases and native equivalents need selected follow-up even where API tests pass. |
| Student / `/student` | Dashboard, classes, timetable, lessons/resources, tasks and attempt screens, results, announcements, notifications, discussions, attendance, catch-up, learning path, progress/review, tutor and profile. Lesson detail adds interactive video, reading-coach interface, experiment and offline pack. | Connected workspace with real class membership and project-level localization. Narrow navigation, locale switching, draft save/resume, receipt, release and error/retry paths are exercised. Web reading shows a mobile-use notice for speech. Full offline practice runs in mobile. |
| Parent / `/parent` | Children selector, dashboard, child classes and lessons, timetable, attendance, catch-up and learning-path summaries, results and result detail, announcements, notifications and profile. | Verified-linked child context scopes requests. Browser checks use seeded families and linked-school flows. Parent views do not equal a general school directory or direct messaging. Pending/revoked links have deliberately limited access. |

Page inventory comes from the [web route tree](../../Wasl/apps/web/src/app), [school model](../../Wasl/apps/web/src/components/school/model.ts), [teacher model](../../Wasl/apps/web/src/components/teacher/model.ts), and [shared navigation](../../Wasl/packages/shared/src/connected.ts). Public landing/sign-in and explicit demo are separate from connected role pages. The demo has local fixtures and session state, while production workspaces go through the Next proxy to Nest. Visual assets, labels, illustrative text and example content are distinct from backend data. A test fixture or navigation label was not used as evidence for CRUD.

## Web and mobile differences

| Area | Web | Connected Expo app |
|---|---|---|
| Platform and school administration | Dedicated shells, platform activity, school search/import, richer detail/filters and lists. | Platform dashboard/schools/profile and school dashboard/users/academics/More. Shared forms support core records. No full counterpart for platform activity or dedicated web admin visualizations established. |
| Teaching | Dedicated class/roster, library, scheduling, gradebook and full teacher AI tools. | Dashboard/classes/submissions, forms, assessments, grading and support in More. Full parity for dedicated web scheduling, list filters and teacher AI drafting was not established. |
| Student | Lesson viewing, assessment lifecycle, result, tutor and progress pages; web offline pack detail is limited. | Same connected API for core learning; adds offline pack UI with local progress and sync plus native speech and device capabilities. Expo Web is a browser export. |
| Parent | Verified child context and richer desktop navigation. | Children/results/notifications/More with verified child context. Core read paths work in Expo Web. Native behavior and complete tablet view remain unverified. |
| Session / files | Same-origin proxy and HttpOnly cookie session; private file streams through proxy. | Direct API transport and bearer auth, native SecureStore, file picker/download/share integrations. Expo Web keeps connected tokens in memory for the page session. Its browser tests do not exercise native picker, share and permissions. |
| Arabic and usability | English and Arabic dictionaries, `lang`/`dir`, logical layouts, role shells, drawers and common forms; CI exercises selected desktop/phone views; the current audit also checked role entry at 820px in both directions. | Arabic/English labels, direction and locale state, portrait layout and responsive in-app views. Native gesture/keyboard/font scaling, device RTL restart and tablet layouts still require acceptance. |

Connected code uses loader, error/retry, empty and success states, but their exact behavior varies by role and panel. Tests include a simulated 503 for the web retry workflow, not exhaustive interruption scenarios. No blanket finding that every control works is made. See [mobile entry](../../Wasl/apps/mobile/App.tsx), [connected navigation](../../Wasl/apps/mobile/src/connected/app.tsx), and [web proxy](../../Wasl/apps/web/src/app/api/wasl/proxy.ts).
