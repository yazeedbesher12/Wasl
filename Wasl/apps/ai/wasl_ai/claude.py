"""The one place that talks to the language model, behind a small interface so it can be swapped or faked in tests."""
from __future__ import annotations

import json
from typing import Any, Protocol

import anthropic

# Server-side refusal fallback: if the main model declines, the API retries on a suitable model in the same call.
FALLBACK_BETA = "server-side-fallback-2026-07-01"


class ModelRefused(Exception):
    """The model declined to answer (stop_reason == "refusal")."""


class Model(Protocol):
    def create(self, **request: Any) -> Any: ...


class AnthropicModel:
    def __init__(self, model: str) -> None:
        # Credentials: ANTHROPIC_API_KEY (or an `ant auth login` profile) from the environment.
        # One attempt within the API's 110 s budget; server-side fallback already covers overload.
        self._client = anthropic.Anthropic(timeout=100.0, max_retries=0)
        self._model = model

    def create(self, **request: Any) -> Any:
        return self._client.beta.messages.create(model=self._model, betas=[FALLBACK_BETA], fallbacks="default", **request)


def usage(response: Any) -> dict[str, int]:
    u = response.usage
    read = getattr(u, "cache_read_input_tokens", 0) or 0
    written = getattr(u, "cache_creation_input_tokens", 0) or 0
    return {"inputTokens": int(u.input_tokens + read + written), "outputTokens": int(u.output_tokens)}


def check(response: Any) -> None:
    if response.stop_reason == "refusal":
        raise ModelRefused()


def text_of(response: Any) -> str:
    return "".join(block.text for block in response.content if block.type == "text")


def json_of(response: Any) -> Any:
    """Structured output: the text is valid JSON for the requested schema."""
    return json.loads(text_of(response))
