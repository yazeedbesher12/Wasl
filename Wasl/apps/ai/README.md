# Wasl AI service

An internal FastAPI service that powers the student AI tutor and the teacher AI tools. Only the NestJS API calls it.

## What it does

| Endpoint | Used by | What it returns |
|---|---|---|
| `POST /v1/tutor/answer` | `POST /api/v1/ai/tutor/ask` (students) | An answer drawn only from the lessons it was sent, with citations |
| `POST /v1/teacher/questions` | `POST /api/v1/ai/teacher/questions` | Draft questions in the same shape the question-bank API accepts |
| `POST /v1/teacher/summary` | `POST /api/v1/ai/teacher/summary` | A lesson summary, key points and vocabulary |
| `POST /v1/teacher/rubric` | `POST /api/v1/ai/teacher/rubric` | A grading rubric whose levels add up to the total |
| `GET /health` | monitoring | `{"status":"ok"}` |

## Who sees what

- The service has no database and no school data. For each request, the API decides which lessons the caller may read and sends only their text:
  - A student gets the published lessons of a class they are actively enrolled in, in an academic year that is not archived.
  - A teacher gets the lessons of their own classes.
- Nothing comes back automatically into the school's records. Teachers review drafts and save the ones they choose through the normal question API.
- The API logs only token counts in `ai_requests`: no question or answer text. It uses these counts to enforce the per-person daily limit, `WASL_AI_DAILY_LIMIT`.
- Retrieval ranks lesson chunks inside the service with BM25. It normalizes Arabic text and needs no embeddings or vector database. Claude's document citations point back to the lesson they came from.

## Run it locally

From `apps/ai`:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt -r requirements-dev.txt
$env:ANTHROPIC_API_KEY = "<your Anthropic key>"
$env:WASL_AI_SERVICE_KEY = "<the same 32+ character secret the API uses>"
.\.venv\Scripts\python.exe -m uvicorn --factory wasl_ai.main:app --host 127.0.0.1 --port 8000
```

Then set these for the API (in `.env`) and restart it:

```
WASL_AI_URL=http://127.0.0.1:8000
WASL_AI_SERVICE_KEY=<the same secret>
WASL_AI_DAILY_LIMIT=40
```

When `WASL_AI_URL` is empty, the AI pages show that the assistant is off, and the API answers `503` without calling anything.

### Settings

| Variable | Default | Meaning |
|---|---|---|
| `ANTHROPIC_API_KEY` | (required) | Read by the Anthropic SDK |
| `WASL_AI_SERVICE_KEY` | (required, 32+ characters) | Shared secret, sent by the API as `x-wasl-service-key` |
| `WASL_AI_MODEL` | `claude-opus-5-5` | Claude model |
| `WASL_AI_MAX_SOURCE_CHARS` | `14000` | Above this much lesson text, the tutor sends only the most relevant chunks |

## Tests

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

The tests use a fake model and make no network calls. The API side is covered by `apps/api/test/ai.memory.spec.ts`, which uses a stubbed AI client.
