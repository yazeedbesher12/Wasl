"""Loopback FastAPI server for the NestJS HTTP integration test."""
import json
import re
from types import SimpleNamespace

from test_service import reply, text
from wasl_ai.config import Settings
from wasl_ai.main import create_app


class IntegrationModel:
    def create(self, *, messages, **_):
        content = messages[-1]["content"]
        if isinstance(content, list):
            documents = [block for block in content if block["type"] == "document"]
            assert len(documents) == 1
            quote = documents[0]["source"]["data"]
            assert quote == "Fictional published lesson content."
            return reply(text("Answer from the published lesson.", [
                SimpleNamespace(document_index=0, cited_text=quote),
            ]))

        lesson = re.search(r'<lesson id="([^"]+)"', content)
        assert lesson and "Fictional published lesson content." in content
        return reply(text(json.dumps({"questions": [{
            "type": "TRUE_FALSE",
            "text": "This question is based on the lesson.",
            "points": 1,
            "options": [{"text": "صح", "isCorrect": True}],
            "explanation": "The source is the published lesson.",
            "sourceId": lesson[1],
        }]})))


app = create_app(Settings.load(), IntegrationModel())
