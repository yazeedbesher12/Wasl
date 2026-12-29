# Adaptive explanations

See [misconception detection and teacher review](misconceptions.md) for approved error patterns, independent verification and targeted remediation.

## Student and family experience

Open Learning path on web or mobile. During practice, or after finishing a diagnostic, the card shows the suggested skill and level of help. Ask for a guiding question, hint, another example, simpler explanation, foundations or less assistance. Linked lesson titles open the existing lesson screen. A published lesson is also the fallback when the tutor is unavailable.

After reviewing instruction, choose **Check my understanding**. The current practice question is set aside until the separate check is answered. Asking for help with a check records assistance for that check. An independent check can follow instruction because its prompt is new. Reloading restores the question and its help state.

Teachers see difficulties, levels used, fallback lessons, check outcomes and recommendations under Learning path rules on web or More on mobile. Parents select a verified child and see completed activity summaries. They never receive the generated text, question keys or pending checks. Recommendations to contact a teacher do not send messages.

## Selection and evidence

The pure policy in apps/api/src/foundation/coaching.policy.ts uses existing adaptive attempts, the frozen prerequisite graph and the pool's minimum and mastery settings. It does not create a separate proficiency label or learning style.

- Prefer the skill being checked or practiced. After a run, prioritize the target with the most recent non-independent observations. Review an earlier prerequisite first when at least two observations are below full success and mean performance falls below the configured mastery threshold. An independent follow-up lets the learner move beyond that prerequisite.
- Released assessment fractions and completed runs provide context. For support in practice, completed diagnoses in the class also inform the choice. Use all prior observations until there are enough local observations, then use a window of the configured minimum. Incorrect, assisted correct and independent correct contribute 0, 0.5 and 1 respectively.
- Start with a guiding question. Additional difficulty and earlier help move the suggestion through a focused hint, a worked example and foundational teaching. A missed check or prerequisite gap calls for foundational instruction. Explicit requests can reduce the support or ask for simpler wording. An independent successful check resets the suggested depth.
- After five requests on one step, pause explanation requests until an answer or fresh check. Recommend teacher support after two consecutive missed checks for a skill, or after at least three checks with neither of the last two independently correct. Do not generate further explanations for that skill in that state.
- Select an unused question for the skill from the sealed pool first, then from approved practice publications in the same class. Prefer easier difficulty, breaking ties by ID. Skip attempted, pending and current IDs for this learner in this class and matching normalized prompts in the candidate pools. When exhausted, ask for more teacher-approved questions. No synthetic quizzes are graded.
- Follow-up attempts affect practice selection and subsequent practice history, including when launched after a diagnostic. They never revise the original diagnostic report, official exam, results or SkillEvidence. A view alone contributes no observation. Asking for an explanation while answering a practice item records help on that item even if the learner requests less help later.

## API and persistence

Each new check stores the number of regular answers already submitted. This lets the policy replay both kinds of attempts in order. An independent check resets the suggested help only while it is the latest observation for that skill. Older checks without an ordering marker retain their original position after the existing answers. The next regular submission saves that position before adding the new answer.

When selecting a fresh check, the server also compares prompts against the learner's earlier diagnostic sessions in the same class. A duplicate with a different question ID is excluded. Other diagnostic publications never supply check questions.

The existing GET /adaptive and verified child endpoint return the role-safe projections in packages/shared/src/coaching.ts. Student commands are relative to /api/v1/adaptive/{poolId}.

| POST | Body | Result |
|---|---|---|
| explain | revision, locale (ar or en), action (recommended, start, hint, example, simpler, foundation or less) | Save the explanation or approved fallback |
| check | revision | Reserve one fresh practice question |
| check/answer | questionId, optionId | Grade the reserved item once |

Refresh the projection after each command. Stale actions return 409. Repeated identical check answers are idempotent. The optional coach field in the existing adaptive session stores assistance events, latest instruction with source fingerprint, a pending pool/item reference, and check attempts. Old sessions work without a backfill. Memory and PostgreSQL use the same scoped transaction and existing forced RLS, with no schema or grant change. The API never stores grading keys in learner state.

## Model and authorization boundaries

There is no per-exam assistance flag. All open EXAM windows for enrolled classes in the active school and unfinished diagnostics pause explanations, check actions, teacher hints and the general tutor. This conservative rule includes time after a student submits until the exam closes. Regular lessons remain accessible through their usual authorization. A disconnected browser cannot retract material a student already saw.

The API picks up to eight published lessons from active class path rules for the skill, falling back to the assigned unit. Use path rules to curate targeted remediation. The API checks active membership, enrollment, year, publication and class ownership. For generated help, it releases the database transaction before calling the existing tutor. It rechecks authorization, source content and session state before saving. The latest response is only displayed while its sources still match. There is no shared response cache.

FastAPI uses the existing /v1/tutor/answer endpoint, chunk ranking, Claude client, citations and WASL_AI_* settings. Only the subject, skill label, language, support instructions and authorized lesson sources are sent for adaptive help. No student identity, responses, prompts from the bank, options, exam keys or precise academic scores are needed. The model receives a server-selected instruction from a fixed list. Retrieved material is untrusted reference data. Model output is displayed as plain text and cannot change policy, permissions, grading or the question selection.

The existing tutor quota and usage ledger apply. Unavailable AI, quota exhaustion, missing valid citations, repeated worked examples or a verbatim bank prompt lead to lesson references instead. With no matching published lesson there is no generation. Refresh after a teacher publishes material. Citation matching and prompt comparison cannot guarantee factual accuracy or catch every semantic paraphrase. A teacher should review curricular coverage. The text tutor may offer a simple diagram, not an automatically generated illustration.

## Verification

The fictional integration case in apps/api/test/ai-http.integration.cjs answers an addition question incorrectly, finishes the diagnostic, obtains cited help through FastAPI and answers a different approved question independently. The original report remains unchanged. The HTTP fixture uses a model double and no live provider. The coaching memory tests also cover prerequisite selection, assistance changes, retry and duplicate handling, outages, revocation and exam restrictions. Run the PostgreSQL lab with the existing ci:database script. Both web test runners support --adaptive-only.
