# Adaptive diagnosis and practice

See [misconception detection and teacher review](misconceptions.md) for approved error patterns, independent verification and targeted remediation.

See [Adaptive explanations](adaptive-explanations.md) for post-diagnostic remediation, practice help and follow-up checks.

## Getting started

Apply the additive Prisma migration 202612270001_adaptive and regenerate the Prisma client. In Prisma mode set WASL_ADAPTIVE_KEY to a new 32-byte random secret encoded as 64 hex digits on every API instance. Use a separate secret from auth and proof keys. Keep a secure backup. Changing or losing this secret makes existing pools unreadable. Pool operations requiring encryption fail closed without the key. Memory mode can use a random process-local key. No backfill, official assessment changes or automatic assignment of existing questions are required.

Teachers open Learning path rules on web (/teacher/paths) or More on mobile. Choose Create activity. Select an assigned class, its unit, your subject bank, mode, question limit (1–50) and target skills (1–20). Approve 1–100 questions. A question receives a primary skill and difficulty from 1 to 3 for this pool only. Existing tags constrain this choice. Untagged questions can be mapped in the editor. Prerequisites are included automatically. Only single-correct multiple choice and true/false are offered. Essays and uploads remain in teacher grading. Short text is excluded to avoid ambiguous marking.

Review the items for unit fit and avoid reusing confidential exam material. Wasl banks have a subject, not a unit or formal approval state. The assigned teacher's explicit publication approves the selected subset for the unit. Teachers can enter a practice hint per item. Never put the answer in the hint.

Students and parents open Learning path on web or mobile. Choose a child first for parents. Answers submit on option selection. Reopening the page restores the current item and any hint already used. Teachers see assigned class progress and completed reports. Parents see completed reports for the selected verified child. Published lesson recommendations use matching active class path rules, falling back to published lessons in the unit. When none are available the report has no lesson link.

## Rules and interpretation

This is a deterministic classroom heuristic. There is no statistical calibration, item response model or official score. The rules below are frozen on publication.

| API environment variable | Default | Meaning |
|---|---:|---|
| WASL_ADAPTIVE_MINIMUM | 3 | Minimum observations, integer 2–50 |
| WASL_ADAPTIVE_MASTERY | 0.8 | High threshold, greater than 0.5 and at most 1 |
| WASL_ADAPTIVE_FOUNDATION | 0.4 | Low threshold, positive and below mastery |

1. Snapshot the student's released skill evidence for the assigned class at start. Each released assessment fraction contributes one observation. Add prior completed sessions in the same class and mode. An independent correct response counts as 1, a correct response with a requested hint as 0.5, and an incorrect response as 0. Diagnostic never uses practice responses or hints.
2. Visit prerequisites before dependents in the published graph. Prefer unblocked skills below the session minimum and balance by number attempted, breaking ties by graph order. Skip a mastered supporting prerequisite when targets need coverage. Once the prerequisite has the minimum attempts or runs out of items, allow the target even if readiness is uncertain. This avoids starving a target when the prerequisite bank is short.
3. Use medium difficulty until at least the minimum observations exist. Then use advanced at or above mastery, easy below foundation, otherwise medium. Choose the nearest unused difficulty, then lowest question ID. After coverage, favor targets below mastery. Stop at the selected limit or explicitly report pool exhaustion.
4. Reports use only this run. Below the minimum, including zero available questions, the result is insufficient evidence. Mastery requires at least the minimum independent successes and an independent success rate at or above mastery. Below the foundation threshold even counting assisted successes in full, recommend foundational instruction. Otherwise recommend practice. Counts, assistance and reasons are visible. Interpret short runs cautiously.

## Persistence and access

GET /adaptive returns the role-specific workspace. POST /adaptive publishes an immutable pool. Students POST /adaptive/{poolId}/start, /help with questionId, or /answer with questionId and optionId. GET /adaptive/children/{studentId}?schoolId=… uses the existing verified child scope. All paths are under /api/v1.

The staff repository supplies questions, options and tags. The tenant write rechecks the class, year, subject, unit and skill closure. The pool seals the question versions, option IDs, grading references, hints, skill graph and rules with AES-256-GCM bound to school, class and pool. Students receive only the current prompt and safe options. The report never contains responses or grading keys.

Each student gets one run per publication. The unique pool/student pair handles competing starts. A single session state holds prior observations, attempts, assistance and next question. Memory copy-on-write or a serializable Prisma transaction commits these together. A repeated identical answer returns current progress. Conflicting or stale answers return 409. Hints are recorded before disclosure. RLS grants the tenant role class-scoped pool reads, staff publication and enrolled learners' own session writes. Reports recheck enrollment and school relationships. No adaptive operation writes submissions, grades, releases or SkillEvidence.

## Fictional example and verification

In apps/api/test/adaptive.memory.spec.ts the Foundations unit has Sums and Doubles. Adam and Sami both see three medium addition items. Adam answers independently and correctly and gets 28 + 28. Sami misses three and gets 1 + 1. Another practice run demonstrates a Sums prerequisite, hint use and a short Doubles pool. The fixture runs in a fresh app and never alters local demo data.

From the workspace, build shared first. Run the API Jest suites matching adaptive, the disposable pnpm ci:database lab and the web test/api-flows.cjs --adaptive-only runner against a separate built web copy with WASL_TEST_WEB_PRODUCTION=1. The lab requires PostgreSQL 17 via Docker.

Current limits include one approved bank per activity, one primary skill per item, teacher-authored hints, no retakes within a publication, and equal weighting of historical observations without decay. A new publication can reuse earlier questions. Listing aggregates school-scoped records in memory, so large cohorts need pagination and query optimization. There is no key rotation workflow or offline answering.

See [Spaced review](spaced-review.md) for short daily reviews of previously learned skills.
