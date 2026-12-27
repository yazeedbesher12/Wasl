"""Request and response bodies. The NestJS API is the only caller; it has already checked who may see each lesson."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Locale = Literal["ar", "en"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class Source(Strict):
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=300)
    text: str = Field(max_length=60_000)


class Turn(Strict):
    role: Literal["student", "tutor"]
    text: str = Field(min_length=1, max_length=4000)


class Usage(Strict):
    input_tokens: int = Field(alias="inputTokens")
    output_tokens: int = Field(alias="outputTokens")


# ---------- Tutor ----------
class Support(Strict):
    level: Literal["guide", "hint", "example", "foundation"]
    simpler: bool
    variant: int = Field(ge=1, le=1000)


class TutorRequest(Strict):
    support: Support | None = None
    locale: Locale
    subject: str = Field(min_length=1, max_length=200)
    question: str = Field(min_length=1, max_length=2000)
    history: list[Turn] = Field(default_factory=list, max_length=12)
    # Published lessons of the student's class, most relevant first (the focused lesson leads).
    sources: list[Source] = Field(max_length=200)
    focus_source_id: str | None = Field(default=None, alias="focusSourceId", max_length=64)


class Citation(Strict):
    source_id: str = Field(alias="sourceId")
    title: str
    quote: str


class TutorResponse(Strict):
    answer: str
    citations: list[Citation]
    grounded: bool
    usage: Usage


# ---------- Teacher tools ----------
QuestionKind = Literal["MULTIPLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER", "ESSAY"]


class QuestionsRequest(Strict):
    locale: Locale
    subject: str = Field(min_length=1, max_length=200)
    sources: list[Source] = Field(min_length=1, max_length=20)
    count: int = Field(ge=1, le=10)
    types: list[QuestionKind] = Field(min_length=1, max_length=4)
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    focus: str | None = Field(default=None, max_length=500)


class OptionDraft(Strict):
    text: str
    is_correct: bool = Field(alias="isCorrect")


class QuestionDraft(Strict):
    type: QuestionKind
    text: str
    points: int
    options: list[OptionDraft]
    explanation: str
    source_id: str | None = Field(alias="sourceId")


class QuestionsResponse(Strict):
    questions: list[QuestionDraft]
    usage: Usage


class SummaryRequest(Strict):
    locale: Locale
    subject: str = Field(min_length=1, max_length=200)
    source: Source


class Term(Strict):
    term: str
    meaning: str


class SummaryResponse(Strict):
    summary: str
    key_points: list[str] = Field(alias="keyPoints")
    vocabulary: list[Term]
    usage: Usage


class RubricRequest(Strict):
    locale: Locale
    subject: str = Field(min_length=1, max_length=200)
    task: str = Field(min_length=1, max_length=4000)
    total_points: int = Field(alias="totalPoints", ge=1, le=1000)
    sources: list[Source] = Field(default_factory=list, max_length=10)


class Level(Strict):
    label: str
    points: int
    descriptor: str


class Criterion(Strict):
    name: str
    description: str
    levels: list[Level]


class RubricResponse(Strict):
    criteria: list[Criterion]
    total_points: int = Field(alias="totalPoints")
    usage: Usage
