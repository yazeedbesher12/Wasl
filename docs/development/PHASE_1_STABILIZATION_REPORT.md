# Phase 1 stabilization

## Initial repository state

The repository root was `D:/Documents/GitHub/Wasl`. The checked-out branch was `Ahmad` at audit baseline `033bbe401d1ed493f39c8470736d34370e866b42`. Local `Ahmad` tracked `origin/Ahmad` with zero ahead or behind. `git ls-remote --heads origin Ahmad main` returned the same commit for both GitHub branches. The local `main` ref was also at the audited commit. There were no newer commits to account for, no tracked modifications or staged entries, and five pre-existing untracked audit reports at `docs/audit/`.

## Findings and changes

| Finding | Root cause and change |
|---|---|
| OPS-02, tracked verification copy | All 986 tracked paths under the root `.verification/` belonged to `.verification/website-review-h7pvtG/`. They comprised 319 paths in copied application trees and 667 dependency paths. The historical website testing report refers to that folder as the location of local evidence. No active script, workspace manifest or CI job depends on the copy. The current scripts and logs in `Wasl/.verification/` are separate and follow `Wasl/.gitignore`. |
| SEC-01, development sample values | The historical snapshot dotenv file contains three development values. They matched the tracked memory configuration example exactly. A local check using the actual API validator confirmed that the old example passed memory-mode configuration validation. The three fields are now blank in the example and validation requires developers to supply their own values. A check with newly generated temporary values passed. |
| QA-01, attendance test loader | The renderer imports staff support, which brings in adaptive support, offline download and the connected session module. That session imports `@wasl/shared/demo`. The web TypeScript config aliases that subpath to demo source, and the Shared manifest only declares its root runtime entry. The CommonJS attendance test resolver handled `@/` but did not resolve the Shared demo subpath. The test resolver now uses the same mapping as the attendance-card test. Application imports, assertions and existing session/data stubs are unchanged. |
| Web test coverage in CI and Turbo | CI previously ran only the proxy suite, and the web package did not define the conventional `test` script. The new script selects all eight existing files that use the Node test runner. Browser integration scripts and the persistent local demo remain separate. CI runs the full web set after Chromium installation. Turbo dry-run selected both `@wasl/api#test` and `@wasl/web#test`. |

### Files changed

| Path | Change |
|---|---|
| `.gitignore` | Narrows the root verification ignore to `/.verification/website-review-*/`. The nested application's ignore rule remains in place. |
| `.verification/website-review-h7pvtG/**` | Removed all 986 entries from the Git index with `git rm --quiet -r --cached -- .verification/website-review-h7pvtG/`. The exact path inventory is available with `git diff --cached --name-status -- .verification/website-review-h7pvtG/`. Every local copy matched its original SHA-256 digest after the index operation. |
| `Wasl/apps/api/.env.memory.example` | Blanks three public sample assignments. The template still exists and its other lines are unchanged. No active dotenv file was edited. |
| `Wasl/apps/web/test/attendance.cjs` | Resolves the real Shared demo source from the isolated attendance test loader. |
| `Wasl/apps/web/package.json` | Adds the canonical `test` script with all eight web suite entry points, retaining the existing individual commands. |
| `.github/workflows/wasl-verification.yml` | Runs the web unit/component tests after Chromium installation, in addition to the existing production and browser checks. |
| `Wasl/docs/ci-verification.md` | Documents clean-install prerequisites and direct or Turbo-based test execution. |
| `docs/development/PHASE_1_STABILIZATION_REPORT.md` | Records Phase 1 evidence and disposition. |

The content manifest verified the five original audit reports, the two available active dotenv files and the current local verification helpers and logs. Application source, lockfile, schema and migrations were preserved. The regression environment used its own memory API and temporary local object storage.

## Credential exposure and follow-up

A local, redacted review compared the three known values with the available active configuration, current process environment, local verification helpers and tracked source/templates. It found the match in the public memory template and no evidence of reuse in the accessible active configuration. The two active dotenv files at this checkout were `Wasl/.env.postgres.local` and `Wasl/apps/web/.env.local`. No runtime secrets were changed. A local heuristic scan for common provider-token formats and PEM private-key headers found no candidates in the scanned configuration and source. This was a limited scan, with no claim about external services, another developer's machine or every Git object.

The combined candidate (staged snapshot removal plus the working-tree template edit) has no matches for the known values in the scanned tracked text. The intentionally retained ignored snapshot still holds its original bytes. Commit `7180cd1` and subsequent reachable history still hold the historical file, as does the unchanged remote HEAD. Removing index entries and sanitizing the example does not remove Git history. No secrets were sent to a scanning service.

If a teammate or operator copied those values into an active environment, identify that environment privately and obtain approval before changing it. Generate a unique memory-only password and two independent signing values locally. Apply them only to the affected configuration during an agreed restart, plan for reauthentication, and verify fresh sign-in and that the previous credentials no longer work. Keep persistent storage outside this operation. No active rotation is needed based on the configuration available to this audit.

## Verification environment and before/after

Tests ran on Windows with Node 24.14.0 and the workspace-pinned pnpm 10.28.0 via Corepack. A fresh `git archive` of the active source was expanded into `%TEMP%/wasl-phase1-20261230-120115/`, excluding active dotenv files and the obsolete snapshot. `corepack pnpm install --frozen-lockfile` succeeded. The audit baseline attendance command was run before overlaying the candidate files. The test count is unchanged. Its one previous failure now passes with the same assertions.

| Check | Before | Candidate |
|---|---|---|
| Focused attendance suite | Fresh reproduction: 2 passed, 1 failed loading Shared demo | 3 passed, 0 failed |
| All web unit/component suites | Audit run: 21 passed, 1 failed | 22 passed, 0 failed across 8 entry points |

| Backend automated tests | 214 passed | 214 passed, 0 failed across 25 Jest suites |
| Production builds | Shared, API and Web passed | Shared, API and Web passed |
| Five-role web workflow | Passed in the audited browser suite | Passed again against the production Next build and fresh memory API |

### Commands and results

The commands below ran from the isolated `Wasl/` workspace. Log filenames refer to the temporary lab.

| Commands | Result |
|---|---|
| `corepack pnpm install --frozen-lockfile` | Passed, and the installed lockfile was preserved. A separate offline metadata-only check for the candidate manifests succeeded. Its lockfile matched the original after normalizing line endings. `install.log` |
| `corepack pnpm --filter @wasl/shared typecheck` and `corepack pnpm --filter @wasl/shared build` | Both passed. `setup.log` |
| `corepack pnpm --filter @wasl/api build`, `corepack pnpm --filter @wasl/api typecheck`, and `corepack pnpm --filter @wasl/api test` | All passed. Prisma client generation and Nest compilation passed. The test total stayed at 214. `api.log` |
| `corepack pnpm --filter @wasl/web typecheck`, `corepack pnpm --filter @wasl/web lint`, and `corepack pnpm --filter @wasl/web build` | All passed. Lint still reports seven pre-existing React hook warnings and zero errors. `webStatic.log` |
| `corepack pnpm --filter @wasl/web test:attendance`, `corepack pnpm --filter @wasl/web exec playwright install chromium`, then `corepack pnpm --filter @wasl/web test` | Passed. The rendered input retained its school-day default and maximum across the two time zones and school midnight. The full set matched all eight existing `node:test` entry points and recorded 22 pass, zero fail and zero skip. `setup.log` and `webUnits.log` |
| `corepack pnpm test --dry=json` | Passed. Turbo selected the API and web test commands. Their actual tests ran independently where reported above. `turboPlan.log` |
| `corepack pnpm --filter @wasl/mobile typecheck` | Passed. `mobile.log` |
| `corepack pnpm --filter @wasl/web test:integration` with `WASL_TEST_WEB_PRODUCTION=1` | Passed. Verified five roles, published learning, grading and release, verified parent access, scoped files, school administration, and session behavior. `browser.log` |

The YAML parsed locally and Chromium installation precedes the new CI test step. GitHub Actions itself was not run in this phase. The initial broad-range credential scan detected no additional recognizable token or private-key signatures in the inspected source or configuration. The same limited signatures found zero candidates among 978 readable snapshot text files. These checks supplement the targeted comparison of the known dotenv assignments.

The second production browser run, `corepack pnpm --filter @wasl/web exec node test/api-flows.cjs --support-only`, also passed with `WASL_TEST_WEB_PRODUCTION=1`. The school administrator recorded attendance, and the student and verified parent each saw it in their own workspace. It also exercised timetable, discussion, progress, skill tagging, path rules, catch-up and alerts. There were two browser runs in Phase 1, selected for the changes. The audit's additional focused browser runs were outside this regression pass.

## Acceptance and remaining risks

**Phase 1 passed locally within the approved scope.** The obsolete index entries are gone while all local copies remain, the known sample values are absent from candidate tracked content, and the complete web unit set passes. The API count and successful five-role production browser flow match the audited baseline. Both the unit date behavior and end-to-end attendance visibility were verified.

Historical copies and remote refs remain at the original commit until an approved publication step. Any reuse in a different or deployed environment remains outside the local verification. Existing hook warnings are recorded above. PostgreSQL, MinIO, Expo device builds and remote GitHub Actions were not executed for this stabilization pass. Existing data, services, and storage volumes were preserved.

## Final Git state

`Ahmad` remains at `033bbe401d1ed493f39c8470736d34370e866b42`, with `origin/Ahmad` synchronized. The GitHub `Ahmad` and `main` refs were verified at that commit. `main` was not modified. The index contains only the 986 approved path deletions. The six related configuration, test and documentation modifications are unstaged. The five original audit reports and this report remain untracked. The working tree is intentionally pending review. No commit, push, or history rewrite was performed.

## Recommended Phase 2 work

1. Qualify the intended PostgreSQL 17 and MinIO stack together using disposable data and separate volumes. Verify the migration replay, restricted roles, cross-school denial, private file access and backup/restore.
2. Rehearse the school-to-parent workflow on that isolated persistent setup. Record the release candidate and the steps for staging, restart and rollback.
3. Run the workflow on GitHub after approval to publish the reviewed changes. Ask other operators privately whether they copied the old values into live configuration and coordinate rotation only where needed.
