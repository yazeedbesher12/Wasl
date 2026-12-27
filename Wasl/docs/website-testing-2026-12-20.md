# Website verification — 2026-12-20

Scope: current local website and API, including the attendance, grade-level and
submission-receipt changes. Tests use existing installed dependencies, synthetic
records, disposable memory apps, temporary files and random loopback ports.
The running development servers and their records are not test targets.

## API inventory and results

All 15 Jest suites passed: **178 tests, 0 failures, 0 skipped**.

| Suite | Tests | Coverage |
| --- | ---: | --- |
| phase1.memory | 49 | Identity, schools, roles, academics, school isolation and approved parent links |
| files-communication.memory | 25 | File authorization, multipart bytes, announcements and notification events |
| assessment.memory | 22 | Attempts, submissions, grading, release and sensitive result access |
| learning.memory | 17 | Resources, question banks and questions |
| native-session-race | 13 | Shared API client's native session ownership and races |
| content.memory | 10 | Units, lesson lifecycle, enrollment and school scope |
| learning-support.memory | 10 | Timetable, discussions, devices, CSV import, attendance, skills, paths and alerts |
| identity-projection | 7 | Mocked Prisma identity-field projections |
| parent-learning.memory | 5 | Cross-school child context, approved links and file/learning access |
| ai.memory | 4 | Existing API behavior with a stubbed provider; no AI service or provider calls |
| native-client.memory | 4 | Existing native transport against an isolated API |
| object-store | 4 | Temporary local files and mocked S3 commands/errors |
| auth-rate-limit | 3 | Login throttling and session revocation |
| attendance-date.memory | 3 | Winter/summer school-date boundaries and record preservation |
| grade-level.memory | 2 | Zero/positive levels, rejected invalid input and preserved records |

Run from `apps/api`:

```powershell
node ../../node_modules/jest/bin/jest.js --runInBand
```

## Focused frontend inventory and results

**14 tests passed, 0 failures** across:

- `session-proxy.cjs`: 7 tests for CSRF, cookies, bounded uploads, logout,
  refresh races and process-local session isolation.
- `attendance.cjs`: 3 tests for school dates, bilingual errors and rendered input
  bounds on devices ahead of and behind the school time zone.
- `grade-level.cjs`: 3 tests for create/edit controls, actual submit validation
  and bilingual API error presentation.
- `submission-receipt.cjs`: 1 Chromium layout test with 24 combinations of
  English/Arabic, desktop/390px/320px, short/long content and pending/released
  scores. Uses rendered source and the real stylesheet order, without a server.

Run from `apps/web`:

```powershell
node --test test/session-proxy.cjs test/attendance.cjs test/grade-level.cjs test/submission-receipt.cjs
```

## Static checks

- Web, API and shared TypeScript checks passed with `--noEmit --incremental false`.
- Web ESLint: exit 0; **0 errors, 7 warnings**. These are existing
  `react-hooks/exhaustive-deps` warnings under `components/workspace/`:
  `detail.tsx`, `editor.tsx`, `learning/attempt.tsx`, `learning/page.tsx` (two),
  `page.tsx`, and `settings.tsx`.
- API's lint script is the same TypeScript check, not a separate ESLint check.
- The isolated Next production build passed, including static page generation,
  lint and type validation; the same seven existing hook warnings remain.

## Browser workflows

The existing `api-flows.cjs` runner covers five-role workflows and also exposes
`--school-admin-only`, `--platform-school-only`, and `--support-only` modes.
`school-admin-flows.cjs` and `teacher-flows.cjs` are helpers, not standalone
runners. Browser verification is staged in a temporary copy of `apps/web` with
its own `.next` directory, using the installed dependencies and shared source.

All four production browser runs exited 0:

| Runner mode | Passed checkpoints | Failed checkpoints |
| --- | ---: | ---: |
| Full five-role workflow | 25 | 0 |
| `--school-admin-only` | 9 | 0 |
| `--support-only` | 9 | 0 |
| `--platform-school-only` | 1 | 0 |

These **44 checkpoints** group multiple assertions; they are not 44 independent
unit tests. They include login/role routing, responsive navigation, school setup,
academic and people CRUD, parent links, timetable/attendance, discussions, lesson
progress, skills/path controls, catch-up plans, assessment authoring, answer drafts,
submission, grading/release, authorized uploads/downloads, announcements,
notifications, Arabic/English layouts, history/search/filter/pagination, workspace
switching, logout, retry and production-process session isolation.

Local logs are under the ignored repository-root directory
`.verification/website-review-h7pvtG/` as `full-browser.log`,
`school-browser.log`, `support-browser.log` and `platform-browser.log`.
Each runner cleaned up the processes and temporary data it started.

Initial staging attempts failed before workflow assertions: one dev-server
startup timeout and two production build failures. The temporary copy first
lacked its app-level dependency junction, then hit a Windows cross-drive Next
resolution failure (`./D:/...` from a copy on C:). With existing dependency
junctions and a copy on D:, production compilation and all four runs passed.
These setup failures are not counted as website assertion failures.

## Findings and stopping point

- No additional website assertion failed in the completed automated runs.
- Source review found a remaining navigation omission: the School Admin
  discussion-moderation route and icon exist, but `school/model.ts` omits
  `discussions` from its navigation groups. It was recorded rather than changed
  when the user stopped further testing and requested the next step.
- Added a repository-root `/.verification/` ignore rule. The nested workspace's
  ignore rules did not cover this root-level test directory. Generated
  verification paths were removed from the index; no commit or push was made.
- The user stopped further testing after the completed runs above. The running
  development servers and their memory records were not used as test targets.

## Coverage gaps and intentionally excluded checks

- Four `db-*.cjs` suites require a marker-verified disposable PostgreSQL lab.
  Docker CLI exists, but the local Docker Desktop Linux engine pipe is absent;
  its availability probe failed. No daemon was started and no image was pulled.
  Memory tests and mocked projections do not prove database constraints/RLS,
  transaction behavior or migrations.
- Real S3/MinIO, outbound push delivery and deployment behavior are not exercised.
- `demo-review.cjs` targets the configured persistent demo and reads its local
  configuration; it is excluded to preserve existing data and sessions.
- `mobile-flows.cjs` exports an Expo bundle and tests native-app transport/UI;
  native build/device coverage is outside this website pass.
- No external AI/Python service tests, new AI implementation, production traffic,
  package installation, commits or pushes.
- Only the installed Chromium browser was exercised; Firefox, Safari/WebKit,
  screen readers and exhaustive keyboard/accessibility checks were not covered.
- The existing CI workflow runs `test:session`, but does not yet invoke the three
  newer attendance, grade-level and receipt scripts. They were run explicitly
  in this local pass.
- Test counts describe executed assertions/suites, not measured line/branch
  coverage percentages or exhaustive manual usability/accessibility coverage.

## Follow-up: empty Results pagination

The QA student's empty Results footer was reproduced in the rendered connected
workspace: it displayed `1 · 0`, combining the page number with the record total.
The shared connected-list footer now uses the same bilingual result summary as
School Admin and Teacher lists. The formatter lives in `src/lib/pagination.ts`;
the School Admin re-export preserves existing consumers. Empty/inverted ranges
show `No results` / `لا نتائج`, and both connected-list controls are disabled
when the record total is zero, even if the current page number is stale.
Populated lists show actual row ranges, including partial final pages.

Added `test/pagination.cjs` and the `test:pagination` script. The three regression
tests cover 80 rendered empty-list combinations (student/parent, Results/Lessons/
Resources/Tasks/Notifications, English/Arabic, first/stale page, unfiltered/no-match
search), four populated range/button cases, and shared staff formatting with
Arabic plural forms. The original rendered footer failed before the fix.

Follow-up validation: **17 focused frontend tests passed, 0 failed**; web
TypeScript passed; ESLint on the three changed source files passed with no
errors or warnings. These follow-up tests used settled synthetic state and the
existing serverless receipt layout check. No running development API/server or
saved record was used or restarted; no discussion message was posted.

```powershell
# From apps/web
node --test test/pagination.cjs test/session-proxy.cjs test/attendance.cjs test/grade-level.cjs test/submission-receipt.cjs
node ../../node_modules/typescript/bin/tsc --noEmit --incremental false
node ../../node_modules/eslint/bin/eslint.js src/lib/pagination.ts src/components/connected/workspace.tsx src/components/school/model.ts
```

## Follow-up: header, Attendance card and notification details — 2026-12-27

Completed the queued changes in that order:

- The shared connected-workspace header is a floating rounded surface. Sign out
  is beside the identity at the far-left leading edge in English, mirrored in
  Arabic. The school/role selector, language buttons, phone Navigate select,
  session callbacks and unsaved-work confirmation remain available. Names wrap
  without ellipsis; long native-select choices retain their full text in options
  and the selected-context title. Phone controls use deliberate stacked rows.
- The student/parent Attendance Record card now has logical padding around its
  heading/accent and all records. Long subjects and notes wrap within zero-minimum
  grid columns; dates take their own row on narrow screens.
- Notification View was calling `GET /notifications/:id`, which had no controller
  route. Added that route, a shared client method, and a service lookup using the
  same current-school, owner and source-visibility checks as the list/read APIs.
  Opening is read-only; marking read remains explicit and idempotent. Created
  and read timestamps now use the shared school-time-zone locale formatter in
  connected lists and details, with ISO instants retained in `<time datetime>`.

Regression tests reproduced the zero-padding Attendance heading and the owned
notification's 404 before the fixes. Final validation:

| Check | Result |
| --- | --- |
| Focused frontend suite | 22 passed, 0 failed |
| Related API suites: files/communication, parent learning, Phase 1 | 81 passed, 0 failed |
| Shared compilation; web/API TypeScript | Passed |
| ESLint on changed connected components | Passed, no warnings/errors |
| Isolated Next production build | Passed; seven existing legacy hook warnings |
| Isolated production browser notification workflow | Passed |
| Source diff whitespace | Passed |

Header coverage includes 56 rendered layouts across Student/Parent, English/Arabic,
seven widths from 320px to 1440px, short/long identities, keyboard focus, control
callbacks, busy states and unsaved-change confirmation. Attendance coverage
includes 24 layouts with all four attendance statuses and long subject/note text.
Notification rendering tests cover list/detail, both locales and read/unread
states. API regressions cover owned details before/after reading, repeated reads,
unauthenticated access, cross-user/school denial, unknown/invalid IDs, revoked
parent links and withdrawn enrollment. The browser test creates a synthetic
assessment submission, follows View, marks read, reloads/reopens, switches locale
and verifies another user's denial. It does not post a discussion message.

```powershell
# From apps/web, using installed dependencies
node --test test/header.cjs test/attendance-card.cjs test/notification-view.cjs test/pagination.cjs test/session-proxy.cjs test/attendance.cjs test/grade-level.cjs test/submission-receipt.cjs
# Against an isolated production build and disposable memory API only
$env:WASL_TEST_WEB_PRODUCTION='1'
node test/api-flows.cjs --notification-detail-only
# From apps/api
node ../../node_modules/jest/bin/jest.js --runInBand files-communication.memory.spec.ts parent-learning.memory.spec.ts phase1.memory.spec.ts
```

No running development server was restarted, and no local memory records were
changed. An API process started before this patch retains its old controllers:
the new detail endpoint loads only on a later restart. `dev:memory` restarts clear
its records, so that restart is deferred. All runtime validation above used
separate processes/fixtures. No database/schema, production authentication, mobile
or AI feature changes, package installation, commits or pushes were performed.
