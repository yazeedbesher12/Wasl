"""Wasl AI service. Internal only: the NestJS API is its sole caller and has already enforced who may read what.

The service holds no school data and no database access. It receives the lesson text for one request,
asks the model, and returns the result. Request bodies are never logged.
"""
from __future__ import annotations

import hmac
import logging
from collections.abc import Callable
from typing import TypeVar

import anthropic
from fastapi import Depends, FastAPI, Header, HTTPException

from . import teacher, tutor
from .claude import AnthropicModel, Model, ModelRefused
from .config import Settings
from .schemas import (QuestionsRequest, QuestionsResponse, RubricRequest, RubricResponse, SummaryRequest, SummaryResponse,
                      TutorRequest, TutorResponse)

log = logging.getLogger("wasl.ai")
T = TypeVar("T")


def create_app(settings: Settings | None = None, model: Model | None = None) -> FastAPI:
    settings = settings or Settings.load()
    model = model or AnthropicModel(settings.model)
    app = FastAPI(title="Wasl AI", version="1.0.0", docs_url=None, redoc_url=None, openapi_url=None)

    def authorized(x_wasl_service_key: str = Header(default="")) -> None:
        if not hmac.compare_digest(x_wasl_service_key.encode(), settings.service_key.encode()):
            raise HTTPException(status_code=401, detail="Unauthorized")

    def run(work: Callable[[], T]) -> T:
        try:
            return work()
        except ModelRefused:
            raise HTTPException(status_code=422, detail="The model declined this request")
        except anthropic.RateLimitError:
            raise HTTPException(status_code=429, detail="The model is busy; try again shortly")
        except anthropic.AuthenticationError:
            log.error("Model credentials were rejected")
            raise HTTPException(status_code=503, detail="The AI service is not configured")
        except (anthropic.APIStatusError, anthropic.APIConnectionError) as error:
            log.warning("Model request failed: %s", type(error).__name__)
            raise HTTPException(status_code=502, detail="The model is unavailable")

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/v1/tutor/answer", response_model=TutorResponse, dependencies=[Depends(authorized)])
    def tutor_answer(body: TutorRequest) -> TutorResponse:
        return run(lambda: tutor.answer(model, body, settings.max_source_chars))

    @app.post("/v1/teacher/questions", response_model=QuestionsResponse, dependencies=[Depends(authorized)])
    def teacher_questions(body: QuestionsRequest) -> QuestionsResponse:
        return run(lambda: teacher.draft_questions(model, body))

    @app.post("/v1/teacher/summary", response_model=SummaryResponse, dependencies=[Depends(authorized)])
    def teacher_summary(body: SummaryRequest) -> SummaryResponse:
        return run(lambda: teacher.summarize(model, body))

    @app.post("/v1/teacher/rubric", response_model=RubricResponse, dependencies=[Depends(authorized)])
    def teacher_rubric(body: RubricRequest) -> RubricResponse:
        return run(lambda: teacher.rubric(model, body))

    return app


def app() -> FastAPI:  # uvicorn --factory wasl_ai.main:app
    logging.basicConfig(level=logging.INFO)
    return create_app()
