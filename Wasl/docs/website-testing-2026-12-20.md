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

## Browser workflows

The existing `api-flows.cjs` runner covers five-role workflows and also exposes
`--school-admin-only`, `--platform-school-only`, and `--support-only` modes.
`school-admin-flows.cjs` and `teacher-flows.cjs` are helpers, not standalone
runners. Browser verification is staged in a temporary copy of `apps/web` with
its own `.next` directory, using the installed dependencies and shared source.

Results are recorded after the isolated run completes.

## Coverage gaps and intentionally excluded checks

- Four `db-*.cjs` suites require a marker-verified disposable PostgreSQL lab;
  memory tests and mocked projections do not prove database constraints/RLS,
  transaction behavior or migrations.
- Real S3/MinIO, outbound push delivery and deployment behavior are not exercised.
- `demo-review.cjs` targets the configured persistent demo and reads its local
  configuration; it is excluded to preserve existing data and sessions.
- `mobile-flows.cjs` exports an Expo bundle and tests native-app transport/UI;
  native build/device coverage is outside this website pass.
- No external AI/Python service tests, new AI implementation, production traffic,
  package installation, commits or pushes.
- Test counts describe executed assertions/suites, not measured line/branch
  coverage percentages or exhaustive manual usability/accessibility coverage.
