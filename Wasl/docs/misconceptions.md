# Misconception detection and teacher review

Wasl identifies **possible error patterns from teacher-approved distractors**, not from a model guessing why a student is wrong. A single wrong answer starts a hypothesis. A separate, unseen question tests that hypothesis before pattern-specific remediation is recommended. This is deterministic educational evidence, not a calibrated diagnosis or confidence percentage.

## Configure on web and mobile

Teachers open **Learning path rules → Create activity** (mobile: **More → Create activity**). Choose class, unit, bank and skills as before. Under **Configure error patterns**, add up to ten patterns, each with Arabic and English names, a skill and optional published remedial lessons. Map incorrect options to the relevant pattern when approving questions. Correct options cannot be mapped. The server requires two distinct normalized prompts per pattern. Allocate more items than the session limit, preferably at least three per pattern for practice, so verification can avoid the current regular question as well as previous attempts.

For example, a teacher labels the distractor `2/5` for `1/2 + 1/3` as “Adding numerators and denominators directly”. A different approved question, such as `2/3 + 1/4`, maps `3/7` to the same pattern; the correct option is `11/12`. A third question can keep a practice verification question available while another regular item is current. Actual IDs and correct options always come from the teacher's bank.

Existing publications and sessions without pattern configuration continue to work. Definitions, option mappings and lesson references are frozen inside the existing encrypted activity snapshot. Later bank edits do not rewrite historical evidence. A new publication is required to change the approved pool.

## Learner behavior

- An independent wrong answer with a mapped distractor is **suspected**, not confirmed. Until verification or teacher review, learners see a neutral request to check their approach; no pattern-specific lesson is selected.
- **Verify with another question** reserves an unused, different normalized prompt for that pattern in the same frozen pool. Questions already attempted, current or pending in any of this learner's activities in the class are excluded, including copied diagnostic prompts with different IDs. It never borrows questions from another diagnostic. This feature does not generate or grade synthetic questions.
- The check resumes after reload. While it is pending, regular answers and adaptive hints/explanations cannot be submitted. Repeated identical submissions are idempotent; conflicting submissions and stale commands return 409.
- A second independent wrong answer matching the same pattern on the verification question makes the pattern **supported**. A correct answer or a different distractor makes it **inconclusive**. Assisted mistakes alone cannot trigger independent verification or confirmation. Repeated ordinary mistakes without a dedicated verification are still suspected.
- Supported or teacher-confirmed/corrected patterns prioritize the corresponding skill, foundational support and any currently published, authorized remedial lessons. Existing AI grounding, quotas, citation checks and static lesson fallback remain in force. A subsequent independent successful practice check returns coaching to its ordinary support ladder while retaining the historical pattern evidence.
- If fresh questions are exhausted, the UI explains the shortage. The hypothesis is not silently confirmed. A teacher can review it or publish another activity with appropriate questions. Detection is scoped to one activity; labels are not automatically merged across publications or schools.
- Unmapped wrong answers remain ordinary errors. No claims about attention, disability, intelligence or fixed learning styles are inferred.

Verification attempts enter the existing practice-check history and later practice context. They do not alter the original diagnostic report, official submissions, released grades or `SkillEvidence`. The engine retains its existing deterministic mastery rules.

## Teacher and family visibility

Assigned teachers see the hypothesized pattern, observed options and prompts, independent/assisted counts, verification evidence and review history. Teachers can **confirm**, **reject**, or **correct** the inference to another approved pattern for the same skill. A nonblank explanation is required. The latest review controls the recommendation; rejection suppresses pattern-specific remediation. Inferences and evidence remain visible alongside the decision for auditability.

Reviews are stored in a separate **append-only `misconception_reviews` ledger**. A teacher never receives permission to update learner answer state. Stale reviews are rejected, and earlier decisions cannot be edited or deleted through the runtime role. Teacher notes and identity/history are omitted from learner and family API projections.

Verified parents see only completed activity summaries and authorized published lesson links. They cannot start verification, review patterns, see pending questions or receive item evidence. Students receive their own checks, never answer keys or option-to-pattern mappings. Open official exam windows and unfinished diagnostics pause the learner's pattern findings, verification, adaptive hints and existing tutor as before.

## API and deployment

Commands under `/api/v1/adaptive`:

| Route | Role | Body |
| --- | --- | --- |
| `POST /` | Teacher | Existing setup plus optional `misconceptions` definitions and per-item `misconceptionTags` |
| `POST /:poolId/misconceptions/verify` | Student | `patternId`, `revision` from current learner finding |
| `POST /:poolId/check/answer` | Student | Existing `questionId`, `optionId` |
| `POST /:sessionId/misconceptions/review` | Assigned teacher | `patternId`, current review `revision`, `decision`, `note`, optional `replacementId` for `CORRECT` |

Existing adaptive home and verified-child endpoints return role-safe `misconceptions` summaries. Teacher `reviewTarget` contains the session ID, revision and approved alternatives. Revisions are opaque state tokens; clients refresh after every command.

Prisma deployments must generate the client and deploy migration **`202612290001_misconception_reviews`** before restarting the API. The new ledger uses forced RLS, verified class relationships and tenant isolation; runtime grants are SELECT/INSERT only. No new provider, key or environment setting is required. Preserve the existing `WASL_ADAPTIVE_KEY`. Memory remains development-only.

## Verification

`misconceptions.memory.spec.ts` exercises provisional detection, independent verification, non-matching checks, assistance handling, exhaustion, protected diagnostics/exams, duplicate/conflicting submissions, review rejection/correction, stale revisions, scope and configuration validation. Existing adaptive/coaching suites remain regression coverage. `db-learning-support.cjs` verifies the workflow with restricted PostgreSQL roles, hidden rows, append-only reviews and continued denial of teacher writes to learner answers.

Browser runners support `--misconceptions-only`: web covers actual teacher configuration, learner verification/reload, Arabic/RTL, review rejection and parent-safe summaries; the Expo web runner covers learner verification/reload, Arabic and native teacher review. These run in GitHub verification as well. Expo browser coverage is not physical Android/iOS device testing.
