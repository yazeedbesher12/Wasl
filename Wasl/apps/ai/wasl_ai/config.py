"""Settings come only from the environment. Nothing here is logged."""
from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    service_key: str
    model: str
    max_source_chars: int

    @staticmethod
    def load() -> "Settings":
        key = os.environ.get("WASL_AI_SERVICE_KEY", "")
        if len(key) < 32:
            raise RuntimeError("Set WASL_AI_SERVICE_KEY to a random value of at least 32 characters (shared with the API).")
        return Settings(
            service_key=key,
            # Claude Opus 5.5 is the default; set WASL_AI_MODEL to change it.
            model=os.environ.get("WASL_AI_MODEL", "claude-opus-5-5"),
            max_source_chars=int(os.environ.get("WASL_AI_MAX_SOURCE_CHARS", "14000")),
        )
