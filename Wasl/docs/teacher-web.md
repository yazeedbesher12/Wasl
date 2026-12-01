
# Teacher web workspace

The Teacher workspace begins at `/teacher` and uses the approved Wasl design
system. The sidebar groups classes, learning materials, assessment and
marking, communications, and personal settings. Arabic is the default
when the browser and account have no preference. Dates and scheduling use
the Palestinian Gregorian locale and the Asia/Hebron timezone. The browser
tests exercise the connected API with fictional records.

## Route and API review

| Web route | Previous UX gap | Redesigned workflow and API |
| --- | --- | --- |
| `/teacher/dashboard` and `/teacher` | Welcome screen emphasized navigation and every class card opened the same list. | Actual classes, assessment count, final submissions awaiting marking in closed or grading assessments, open and scheduled assessments, published announcements, and unread count. |
| `/teacher/classes`, `/teacher/classes/:id` | Class list had limited context and no usable detail or roster. | `GET /teacher/classes` and the assignment roster provide subject, section, grade, academic year, paged students, and links to the class units and assessments. |
| `/teacher/units`, `/teacher/lessons`, `/teacher/resources` | Unrelated lists, ambiguous selectors, and missing publication consequences. | Lists, detail/creation/edit screens, and contextual creation follow the existing unit, lesson, and resource API. A lesson can be published or archived. Resources are authored in an assigned draft lesson. Binary upload, file metadata lookup and authorized download are kept separate. |
| `/teacher/banks`, `/teacher/questions` | Bank and question ownership was unclear and option authoring was generic. | Filter by subject and bank, create/edit personal banks, author supported question types, and show marks and correct options. Shared banks for assigned subjects remain readable. |
| `/teacher/assessments` | Question picker listed banks across subjects and consequential actions used a generic browser confirmation. | Create or edit a draft, select and order questions from the assigned subject's banks, set optional start and deadline, view marks, publish, unpublish when eligible, close, start marking, release results, and archive. |
| `/teacher/submissions`, `/teacher/gradebook` | A combined list lacked an assessment context and could display raw student IDs. | Select an assessment and status, search by roster name, preview an authorized final submission, inspect answers/attachments, and save marks and feedback. Return to the assessment to release results. Gradebook details and direct submission links remain accessible. |
| `/teacher/announcements` | Academic audience was displayed as a generic field and confirmation gave no audience consequence. | Read visible announcements and author, publish, or archive announcements for the teacher's assigned classes. School-wide announcements are read-only to teachers. |
| `/teacher/notifications` | The generic detail view called an endpoint that does not exist. | Authorized inbox preview, read-state filtering, unread count, mark individually or in bulk, and contextual announcement/submission links. |
| `/teacher/profile` and `/teacher/settings` | Account form omitted preferred language; account and switch actions lacked shared layout. | Profile name, persisted preferred language, browser language selection, authorized workspace switch and sign-out use the existing session and account controls. |

Resource detail paths use `/:id`. Creation uses `/new`, and supported edits
use `/:id/edit`. Directory search, filters, and pages live in the URL.
Relationship options show user-facing titles and academic context instead of
identifiers. Published records and archived academic years retain the
read-only boundaries enforced by the API.

## Backend boundaries

- The API owns permissions, active context, publishing guards, author locks,
  answer visibility, grading eligibility, and attachment access.
- Assessment visibility uses the server's effective status. Only an unused
  assessment can return to draft. The Teacher submission list excludes private
  in-progress work, so the server decides if a started assessment can be
  unpublished. Results can be released after every final submission is graded.
- A submission DTO has a student identifier but no name. The UI uses the class
  roster to display names. A historical student outside that roster can appear
  as “Name unavailable”.
- There is no separate notification-detail endpoint. Notification preview uses
  the existing authorized list. Teacher announcement creation requires an
  assigned class. Dedicated attendance, timetable, bulk grading, and deletion
  are outside the existing contracts.
- Assessment schedules send ISO instants interpreted from Palestine wall
  times. A skipped wall time is invalid. For a repeated clock time, the
  editor chooses the earlier occurrence unless preserving an unchanged value.

## Local verification

From the inner Wasl workspace, use the configured development environment
to review an existing teacher account at `http://localhost:3000/teacher`.
Use the isolated regression runner to create fictional records and screenshots.

```powershell
npx --yes pnpm@10.28.0 --filter @wasl/web build
$env:WASL_TEST_WEB_PRODUCTION = '1'
$env:WASL_TEST_ARTIFACTS = Join-Path (Get-Location) '.verification/teacher-redesign'
npx --yes pnpm@10.28.0 --filter @wasl/web test:integration
```

The integrated browser checks cover School Admin and Platform Admin as well as
Teacher, Student, and Parent. The mobile regression command is
`npx --yes pnpm@10.28.0 --filter @wasl/web test:mobile`.
