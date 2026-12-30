# Test and verification report

Commit `033bbe401d1ed493f39c8470736d34370e866b42`, branch `Ahmad`, 30 December 2026 local time. Windows PowerShell, Node 24.14.0, pnpm 10.28.0 via Corepack, Python 3.12 in a temporary virtual environment and Playwright Chromium. The source archive used current `Wasl/` files and the CI definition at HEAD. The checkout's environment files, services and existing data were kept out of the lab. The temporary lab path is `%TEMP%/wasl-audit-20261230-112300/` on this machine. Logs listed here are local evidence, outside the repository.

## Build, lint and automated tests

| Command in the isolated `Wasl/` workspace unless specified | Outcome and log |
|---|---|
| `git archive --format=zip -o <lab>/source.zip HEAD Wasl .github` (from original Git root), then PowerShell `Expand-Archive` | Current tracked app source isolated successfully. The stale root snapshot was excluded. |
| `corepack pnpm --version`, `corepack pnpm install --frozen-lockfile` | Passed. Five workspace projects, 1,286 installed packages, original lockfile. pnpm ignored the optional Scarf lifecycle script under the repository allowlist. |
| `corepack pnpm --filter @wasl/shared typecheck` and `corepack pnpm --filter @wasl/shared build` | Both passed. `base.log`. |
| `corepack pnpm --filter @wasl/api build`, `corepack pnpm --filter @wasl/api typecheck`, `corepack pnpm --filter @wasl/api lint` | All passed. API “lint” runs TypeScript. Prisma Client generation is part of the production build. `base.log`. |
| `corepack pnpm --filter @wasl/api test` | **214 passed, 0 failed**, 25 suites. Covers memory integration and unit tests including phase-one roles, scopes, auth rate and session handling, assessments, files, communications, attendance, native transport, adaptive coaching/review, video, reading, offline packs and experiments. `base.log`. |
| `corepack pnpm --filter @wasl/web typecheck`, `corepack pnpm --filter @wasl/web lint`, `corepack pnpm --filter @wasl/web build` | All passed. Lint reported 0 errors and 7 hook dependency warnings. The build generated 14 static pages and the dynamic routes reported by Next. `webstatic.log`. |
| `corepack pnpm --filter @wasl/web exec playwright install chromium` | Passed. `chromium.log`. |
| `corepack pnpm --filter @wasl/web exec node --test test/session-proxy.cjs test/attendance.cjs test/attendance-card.cjs test/grade-level.cjs test/submission-receipt.cjs test/pagination.cjs test/header.cjs test/notification-view.cjs` | **21 passed, 1 failed**. Attendance picker render fails to load `@wasl/shared/demo` via `connected/session.tsx → offline-download.tsx → adaptive.tsx → staff.tsx`. Calendar logic, localized errors and narrow attendance card all passed. Next build resolves the alias through its configured paths; this failure is in the test entry point. `webt.log`. |
| `corepack pnpm --filter @wasl/mobile typecheck` | Passed. `mobilecheck.log`. |
| `corepack pnpm --filter @wasl/mobile exec expo export --platform android --max-workers 2 --output-dir ../../../android-bundle` | Passed. Bundled 1,151 modules and produced a Hermes bundle and metadata. This is an Android JS-bundle check. `expo.log`. |
| `corepack pnpm --filter @wasl/mobile exec expo prebuild --platform android --no-install` | Passed. Generated the native project only in the test copy. Expo warned about the optional system UI dependency. `expo.log`. |
| `py -3.12 -m venv ..\python`, `..\python\Scripts\python.exe -m pip install -r apps/ai/requirements-dev.txt` | Passed. AI dependencies installed in the lab venv. |
| `..\..\..\python\Scripts\python.exe -m pytest -q` and `..\..\..\python\Scripts\python.exe -m pip check` (from `apps/ai`) | **17 passed, 0 failed**. One OpenTelemetry deprecation warning. pip found no broken requirements. Tests cover fake-model tutor, citation and teacher outputs. |
| `..\python\Scripts\python.exe ..\verify-ai-http.py` | **3 passed, 0 failed**. Temporary wrapper ran loopback Uvicorn `--app-dir apps/ai/tests http_fixture:app`, checked `/health` returned 200, then ran `node -r ts-node/register/transpile-only --test test/ai-http.integration.cjs` in `apps/api`. Verified tutor citation, adaptive remediation preserving the original score and normalized teacher question draft. Provider was a fixture; no genuine provider key or educational data was used. `aihttp.log`. |
| `corepack pnpm ci:audit` | Passed the repository's high/critical gate. Registry returned **0 critical, 0 high, 4 moderate, 1 low** in each full and production query. The report names semver (GHSA-rfgr-cjwv-66j6), ua-parser-js (GHSA-xmcr-vgrj-vxj8) and minimatch (GHSA-3924-r96c-gp9w and GHSA-p9q2-3w37-w9wr). The semver advisory was reported for two versions. Python dependency consistency was checked with pip; a Python advisory scan was not run. `audit.log`. |

## PostgreSQL, MinIO and API smoke

| Check | Actual result |
|---|---|
| `docker ps --format '{{.Names}} {{.Status}} {{.Ports}}'`, `docker --context default info --format '{{.ServerVersion}}'` and loopback probes on 55437/59000 | Docker named pipes unavailable and default project ports idle. The existing persistent environments were not started or mutated. Docker Compose and the official PostgreSQL 17 container harness were not run. An unrelated listener on 5432 was left alone. |
| `node scripts/audit-native-pg18.cjs` | Supplemental PostgreSQL **18.3** run used the repository CI script copied into the lab and adapted for native `initdb`, `pg_ctl` and `psql`. Only temporary version checks were changed from 17 to 18 where needed. The marker, role, loopback and isolated database checks remained in place. The wrapper used a new loopback cluster on 55436 and ran Prisma `validate`, `migrate deploy` twice, `migrate status` and ledger hash comparison. **All 24 migrations** applied and repeated without pending work. Server stopped at the end. `pg18.log`. |
| PostgreSQL regression scripts invoked by the wrapper | `db-identity-boundary.cjs` 6 pass, `db-verified-subjects.cjs` 6 pass, `db-assessment-sensitive.cjs` 16 pass, `db-learning-support.cjs` 7 pass. **35 passed, 0 failed** including suite parents/children as counted by the Node runner. Scope, roles, session serialization, verified subject reads, grade release, child-linked files, restricted staff data, and learning-support acceptance exercised. This differs from the project's PostgreSQL 17 image. |
| `curl.exe -fLsS --max-time 100 -o ..\minio-linux <pinned MinIO GitHub release URL from infra/minio/Dockerfile>`, `Get-FileHash ..\minio-linux -Algorithm SHA256`, `node audit-minio.cjs` | Hash matched the pinned linux-amd64 release. Initial WSL path translation failed, then the isolated WSL launch succeeded with a new data directory and generated credentials. `/minio/health/live` returned 200. The actual Nest S3 adapter verified readiness, wrote/read a fictional object, denied anonymous GET with 403, and returned 404 after removing that temporary object. This used a private lab bucket and lab credentials, not full Compose IAM commissioning. `minio-final.log`. |
| API smoke in browser harnesses | Fresh loopback memory API reported healthy, served connected five-role login and verified private local file download. Anonymous session returned 401. Tests asserted role restrictions, session cleanup and scoped release. These runs used existing repository demo fixtures and isolated file storage. |

The test-only scripts used above live in the temporary workspace. An initial native PG wrapper invocation via `corepack pnpm exec node scripts/audit-native-pg18.cjs` lacked a pnpm lifecycle variable. The direct Node rerun used the resolved Prisma CLI and passed. No test code or version check was changed in the original checkout.

## Browser and Expo Web

- `WASL_TEST_WEB_PRODUCTION=1 corepack pnpm --filter @wasl/web test:integration` (environment variable set in PowerShell) passed against the built Next application and memory API. The suite asserts five role logins, 390px student navigation, Arabic RTL and English LTR transitions, CSRF and cookie handling, contextual authoring, draft/resume/submit, grading/release, verified parent access, upload/download, announcements, error/retry, school provisioning, profile edits and scoped logout. The web restart test also passed and confirmed cross-process cookies fail closed. `webbrowser.log`.
- `corepack pnpm --filter @wasl/web exec node test/audit-tablet.cjs --audit-tablet` passed **10 of 10** cases in a temporary derivative of the existing Playwright harness. Each role landed in its expected workspace at 820px in Arabic RTL and English LTR with a visible main area and no body-level horizontal overflow. This checks entry layout and real login, without asserting the layout of every subpage. `tablet.log`.
- `corepack pnpm --filter @wasl/web test:mobile` and `corepack pnpm --filter @wasl/web exec node test/mobile-flows.cjs --misconceptions-only`, `--review-only`, `--adaptive-only` all passed (**4 process runs**). Each exported Expo Web and drove Playwright Chromium. Verified test-account login, permitted content, draft and submission receipt, linked parent access, adaptive publication/diagnostic, misconception verification and teacher review, Arabic and spaced-review persistence/cap after reload and re-login. This does not test SecureStore persistence. `mobilebrowser.log`.
- The browser scripts assert workflows and return exit codes. Their `PASS` checkpoint lines are not counted as unit-test assertions. Desktop/phone checks cover selected pages. Tablet checks cover dashboards/entry flows. Physical phones and screen readers were not exercised.

## Gaps in executed coverage

The persistent demo command `corepack pnpm --filter @wasl/web test:demo` was not executed because it points at existing developer configuration, a persistent stack and fixture writes. Its browser counterpart ran against fresh memory fixtures. Official PostgreSQL 17 tests and the complete PostgreSQL 17 + MinIO deployment remain pending. The PostgreSQL 18 and MinIO runs were isolated and independent. No live Anthropic, native push delivery, Android hardware speech recognition, iOS build, hosted TLS/ingress or school data was tested. No Android device was attached according to `adb devices -l`.

## Focused production web browser runs

Each line used `corepack pnpm --filter @wasl/web exec node test/api-flows.cjs <flag>` with production test mode. The default suite and all seven focused runs completed successfully (**8 passed runs, 0 failed**).

| Flag | Verified checkpoint |
|---|---|
| `--school-admin-only` | Directory creation and membership changes, academics CRUD/state, assignment/enrollment, dashboard counts, parent links, announcements, profile, bilingual filtering, keyboard and narrow navigation. |
| `--platform-school-only` | New school and administrator, saved account, fresh sign-in and target workspace. |
| `--notification-detail-only` | View-read-reopen-reload, date localization and another user's detail denied. |
| `--adaptive-only` | Teacher publication, hints, continuation and report, Arabic, permitted parent lesson. |
| `--misconceptions-only` | Independent verification, resuming across reload, review and safe parent summary. |
| `--review-only` | Eligibility, resume, assisted answer, daily cap, Arabic and parent summary. |
| `--support-only` | Nine UI checkpoints: CSV preview/reject/import, timetable, attendance, discussion, lesson completion, skill/question tagging, learning-path rules, catch-up and an alert scan with no data. |

No focused browser case verified physical microphone, video playback on Android, native push or repeated device-offline reconnect. The recent lesson features retain backend regression evidence and separate acceptance work.


## Native Android packaging

- Initial command, from the generated lab `apps/mobile/android`: `gradlew.bat assembleDebug --no-daemon --max-workers=2`. Java 17 and the SDK at `D:\Android` were used. Gradle automatically installed Android SDK Platform 37.0 revision 2 into that SDK. Source and configuration in the Git checkout were unchanged.
- **Initial build failed** at `:react-native-worklets:buildCMakeDebug[arm64-v8a][worklets]`. CMake/Ninja could not create a 269-character target directory derived from the long Windows audit path. Expo export and native prebuild had already succeeded. The long-path failure blocks treating the first attempt as an APK build. `expo.log`.

- **Short-drive ARM64 retry also failed**. From a temporary mapping of the same lab to `W:`, ran `gradlew.bat assembleDebug --no-daemon --max-workers=4 -PreactNativeArchitectures=arm64-v8a`. Gradle resolved the dependency back to the underlying long physical path and Ninja hit the same error. The temporary drive mapping was removed. No APK was produced, so manifest/signature validation and install tests could not run. `expo-short.log`. No emulator was configured by `D:\Android\emulator\emulator.exe -list-avds`.
- Android native result is separate from the successful JavaScript bundle export and four passing Expo Web workflows. Verify packaging from a physically short checkout or a clean Linux Android runner, then exercise the device-specific workflow against the intended API configuration.

## Final workspace check

Git reported `Ahmad...origin/Ahmad` at `033bbe401d1ed493f39c8470736d34370e866b42` with zero ahead/behind. The audited `main` and GitHub `main`/`Ahmad` refs were at the same commit in the final remote check. The only added files in the original repository are these five untracked audit reports. The isolated PostgreSQL instance was stopped and no existing data, application files, environment files or Docker volumes were modified. No commit or push was performed.
