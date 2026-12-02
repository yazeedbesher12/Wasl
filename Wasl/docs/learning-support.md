# Release 1 completion and Release 2 learning support

This document covers what the API, the database, the web app and the mobile app now provide beyond the core lesson-to-assessment workflow. The contracts are in `packages/shared/src/support.ts`, and the typed client methods are in `WaslClient`.

## Features

| Area | What it does | Who |
| --- | --- | --- |
| Timetable | Weekly periods per class. The API refuses a period that overlaps another period of the same section or the same teacher. | Administrator manages; teacher, student and verified parent read |
| Discussions | A thread per class question, with replies. The teacher or administrator can lock a thread. | Assigned teacher and enrolled students post; administrator moderates |
| Devices and push | `POST /devices` registers an Expo push token per member and school. When `WASL_PUSH_ENABLED=true`, notifications written in a request are delivered after it succeeds. | Every school member |
| CSV import | `POST /users/import` takes `email, fullName, role, password` (Arabic headers and role names also work). `dryRun` checks the file only. If any row has an error, nothing is written. | Administrator |
| Attendance | Daily sheet per class. Students and parents see their own record and rate. | Teacher and administrator record |
| Lesson progress | Opening a lesson marks it started, and the student marks it finished. Progress never goes backwards. | Student writes; class staff read |
| Skills | Skills per subject, with prerequisites (cycles are refused). Teachers tag questions with skills. | Subject teachers and administrator |
| Skill evidence and skill map | On results release, each graded student gets evidence rows: one for the whole assessment and one per tagged skill. A skill's score is earned over possible across all evidence. Levels: below 50 is weak, below 80 is developing, 80 or above is mastered. | Computed by the API; read by the student, parent and class staff |
| Learning paths | A rule reads: if the skill score is below the threshold, suggest a lesson, a task or a note. Paths are computed on read and ordered by prerequisite depth, then by score. | Teacher writes rules; student and parent read |
| Catch-up plans | Missed work in an absence window: lessons published in the window and not finished, plus tasks that were open and not submitted. Foundations come first. Items are spread evenly over chosen study days until the deadline. The student ticks items off. | Teacher creates; student and parent follow |
| Support alerts | A teacher-run scan raises alerts once per student, kind and period:<br>• three absences in 14 days<br>• two overdue tasks<br>• a falling or low average on released results<br>• a skill below 40% with at least two pieces of evidence | Class staff |
| Interventions | A goal, actions and a follow-up date. Linking one to an alert acknowledges the alert. | Class staff |
| Deadline load | `GET /schedule-check` counts assessments due in the class section on a day and within ±3 days. It returns counts only, so other teachers' work stays private. The assessment editor warns at 2 on the same day or 3 nearby. | Class staff |

## Database security

Migration `202612020001_learning_support` adds 15 tables. They enforce integrity in the database itself:
- composite same-school foreign keys
- check constraints
- column-level update grants

Every table has forced row-level security. The policies use `SECURITY DEFINER` helpers in `wasl_support`, which are owned by `wasl_subject_verifier` and build on the existing signed proof (`wasl_assessment.verified_actor`).

Each operation uses a specific proof:

| Operation | Proof used |
| --- | --- |
| Reads | `metadata`, with the actor as target |
| Parent reading a child | `read`, with the child as target |
| Staff writes | `content-write` |
| Students and parents writing their own rows | `metadata` |
| Question tags | The question-bank proof (`staff-write`) |
| Skill evidence | Inserted only while releasing that assessment (`staff-release`). The policy recomputes earned and possible from the stored marks and tags. |
| Push lookup | `wasl_support.push_targets` only returns tokens for notification rows written in the current transaction. |

`pnpm ci:database` runs `apps/api/test/db-learning-support.cjs` against a disposable PostgreSQL 17. The test exercises every workflow through the restricted roles and attempts direct SQL attacks: no proof, wrong actor, wrong school, and forged evidence.

## Deliberate limits

- **Support alerts:** they are raised when a teacher presses *Scan now*. There is no nightly job yet, so Redis and BullMQ are not needed.
- **Push:** this needs an EAS project id in the mobile `app.json` (`extra.eas.projectId`) and `WASL_PUSH_ENABLED=true` on the API. Without both, in-app notifications work as before.
- **Live online classes:** the online-class sessions in the design remain out of scope.
