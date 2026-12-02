
# School Administrator web workspace

The connected School Admin entry point is `/school`. The sidebar separates
student affairs, teacher affairs, academic organization, communications, school
access, and the personal account. The role uses the same workspace, navigation,
dialog, table, field, feedback, and typography components as Platform Admin.

## Workflows

- **People and access** — `/school/teachers`, `/school/students`, and
  `/school/parents` use the existing role-filtered users and memberships API.
  Creating an identity and granting access to an existing identity are
  separate actions. The account's global status and its access to the current
  school are displayed separately.
- **Academic organization** — Manage years, semesters, grades, sections, and
  subjects. Start related forms from a year, grade, section, or person record
  to carry the known relationship into the form. The assignment roster is
  scoped by the API to eligible, actively enrolled students.
- **Enrollment and family links** — Update enrollment status from the detail
  page. Verify or revoke relationship access using the supported state changes.
  Pending rejection and verified revocation both map to the same backend
  status, so the stored record cannot distinguish those two histories.
- **Communications** — Publish or archive announcements after reviewing the
  audience, and read or mark notifications as read. Notification previews use
  the authorized inbox and can open a published announcement. They do not
  call a notification-detail endpoint.
- **Personal account** — Edit the name and preferred language, switch to
  another authorized workspace, or sign out. The header language control
  persists an interface preference for the current browser. The account
  language applies when no explicit browser preference is present.

Academic and people directories retain their search, filters, and page in
their URLs. Relationship-name lookups and filters that the API does not
accept are applied to already authorized, paginated results. A server-side
join and filter contract would make these views cheaper at large school sizes.
Dashboard counts come from the school overview and list totals. The people
metrics count identities with an active membership in the specified role.
Arabic defaults, Palestinian Gregorian formatting, and the Asia/Hebron
timezone are shared with Platform Admin.

`/school/users` and `/school/academics` remain available. The old classes
route shows teaching assignments, and `/school/settings` shows the localized
account page. Authorized off-menu learning and assessment routes retain
their existing screens and API permission checks.

## Backend limitations

- Attendance, timetable, and advanced school reports need separate backend
  features.
- Bulk people import/export, invitation delivery, and School Admin password
  reset are unavailable.
- Student transfer currently requires updating the old enrollment and
  creating a new one as separate operations. There is no atomic transfer.
- Assessment read endpoints support existing authorized deep links. A
  dedicated school-wide oversight workflow and aggregate reporting require
  separate product and API work.
- Subject creation requires both Arabic and English names under the current
  contract. School and personal names follow the existing Arabic-first
  naming rules.

## Local review

Run from the inner `Wasl` workspace. For an already configured local
PostgreSQL and MinIO environment, run the first two commands once, then run
the API and web commands in separate terminals.

```powershell
npx --yes pnpm@10.28.0 db:dev:up
npx --yes pnpm@10.28.0 storage:dev:up
npx --yes pnpm@10.28.0 db:dev:api
npx --yes pnpm@10.28.0 --filter @wasl/web dev
```

Open `http://localhost:3000/school` and sign in with an existing School
Administrator account for an active school. Use the account page to switch
schools when the signed-in user has multiple memberships.

The integration runner creates its own fictional records using an isolated
API process. Use it for a repeatable review and optional Arabic screenshots.

```powershell
npx --yes pnpm@10.28.0 --filter @wasl/web exec playwright install chromium
$env:WASL_TEST_ARTIFACTS = Join-Path (Get-Location) '.verification/school-admin-browser'
npx --yes pnpm@10.28.0 --filter @wasl/web test:integration --school-admin-only
Remove-Item Env:WASL_TEST_ARTIFACTS
```
