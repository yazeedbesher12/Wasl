# Spaced review

Students open **Learning path → Spaced review** on web or mobile. Teachers use their existing Learning path rules / Create activity screen to see review summaries; verified parents use their child's Learning path. Arabic, English and RTL use the same API.

A short session contains at most **five due skills per class**, one question per skill. The student starts explicitly; loading a page does not record practice or advance an interval. A school-day boundary uses Asia/Hebron, including daylight saving. An unfinished session survives midnight and is resumed before a new one can be reserved. Once completed, the class cannot create another session on that calendar day. Overdue skills are ordered by due date, then skill ID. There is no notification cron, streak punishment or paid provider requirement.

## Eligibility and intervals

A skill becomes eligible from existing released `SkillEvidence` with at least 80% credit, or a completed adaptive activity whose per-skill report is `mastered` under its frozen rules. Merely opening a lesson or asking for help does not qualify a skill. Existing historical activities have no observation timestamps, so the first review is due **on discovery**, not on an invented past learning date. Newly discovered skills join the next available daily session.

Independent correct review answers step through **1, 3, 7, 14, 30, 60 days**, capped at 60. Incorrect answers and correct answers with assistance reset the independent streak and schedule the skill for tomorrow. The due date is computed from the actual submission day, including when a session is late. This is a transparent deterministic schedule, not a statistically calibrated forgetting model.

Review schedules are separate from proficiency labels. Review never changes official grades, submissions, diagnostic reports or `SkillEvidence`. It retains the existing mastery model and uses that evidence to decide eligibility.

## Approved, fresh questions and help

Only frozen teacher-approved **PRACTICE** pools in the same class supply review questions. Neither other diagnostic pools nor AI-generated text supply graded items. For each due skill the server selects the easiest available approved item, ties by pool/item ID. Wrong answers return currently published authorized lesson links for remediation. Optional teacher-authored hints are recorded as help before disclosure and remain recorded on reload.

The server excludes previously reserved review questions, adaptive answers/checks, current or pending adaptive questions, and normalized copies of those prompts, even under a different ID. Used review references are retained across days. If fresh questions run out, the skill stays due and the interface asks for additional teacher-approved questions. No interval is extended and no synthetic answer is graded.

A review reservation blocks adaptive activity commands and coaching for the same class until completion, preventing a concurrent adaptive flow from revealing or consuming the reserved question. General tutoring pauses while a review is pending. Reviews themselves pause during open official EXAM windows, unfinished diagnostics or an independent misconception verification. Regular lesson access follows existing permissions; external help cannot be detected.

## Storage and authorization

`spaced_review_states` holds one learner/class record: schedules, used pool/item references and the latest daily session with saved answers and help flags. It contains no answer keys or bank prompts. Items are resolved and graded from the existing encrypted publication snapshots on the server. This ledger currently retains only the latest day's answer outcomes and all reserved references, not a full longitudinal answer analytics history.

The new migration enables **forced RLS** and verified learner/class relationships. Only the enrolled learner may insert/update their own state; teachers and parents have read-only summaries. API projections never return pending questions, options, help or individual answer feedback to teachers or parents. Cross-school, unrelated-teacher and unverified-child access remains denied. Archived years are read-only. The existing memory copy-on-write and PostgreSQL serializable transactions protect reservations, submission and interval changes. Duplicate identical submissions are idempotent; stale-day, out-of-order or conflicting submissions return 409.

Deploy `202612290002_spaced_review`, generate Prisma, and restart the API. No new secret or external service is required; preserve `WASL_ADAPTIVE_KEY`. Memory storage remains development-only.

| Endpoint under `/api/v1` | Role | Purpose |
| --- | --- | --- |
| `GET /review` | Student, teacher | Own due skills/session or assigned class summaries |
| `GET /review/children/:id?schoolId=...` | Verified parent | Linked child's safe summaries |
| `POST /review/:classId/start` | Student | Reserve/resume daily review |
| `POST /review/:classId/help` | Student | `{questionId, day}`; save assistance before returning hint |
| `POST /review/:classId/answer` | Student | `{questionId, day, optionId}`; grade once and schedule next review |

The client reloads after a successful command, and offers Reload after failed/network requests. Revision-free submission uses the current session day and reserved question ID, never a caller-supplied skill, interval or grade.

## Verification

The memory suite covers learning eligibility, fresh questions, saved/resumable sessions, independent versus assisted outcomes, wrong answers, increasing/capped intervals, midnight/month/year/leap-day boundaries, duplicate/conflicting submissions, paused diagnostics, school/role isolation and teacher/parent projections. PostgreSQL regression coverage runs the HTTP workflow through restricted roles, concurrent starts/answers, persisted schedules and denied teacher/parent writes. Existing adaptive/coaching/misconception suites cover compatibility.
