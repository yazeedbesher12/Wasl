"""Keyword retrieval over lesson text: Arabic-aware normalisation, paragraph chunks, BM25 ranking.

The API sends only lessons the caller may already read, so retrieval never widens access;
it just keeps the prompt small and focused on the passages that match the question.
"""
from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass

# Harakat, Quranic marks and tatweel carry no meaning for matching.
_DIACRITICS = re.compile(r"[ؐ-ًؚ-ٰٟۖ-ۭـ]")
_TOKEN = re.compile(r"[^\W_]+", re.UNICODE)  # letters and digits in any script; drops ؟ ، and other punctuation
_ALEF = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ة": "ه", "ؤ": "و", "ئ": "ي"})
_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")
_STOP = {
    # Arabic function words
    "في", "من", "على", "الى", "عن", "ما", "ماذا", "هل", "هو", "هي", "هذا", "هذه", "ذلك", "تلك", "ان", "او", "ثم",
    "كيف", "لماذا", "متى", "اين", "مع", "كان", "كانت", "التي", "الذي", "الذين", "لا", "لم", "لن", "قد", "كل", "بين",
    "يا", "و", "ف", "ب", "ل", "ك",
    # English function words
    "the", "a", "an", "of", "to", "in", "on", "and", "or", "is", "are", "was", "were", "what", "how", "why", "when",
    "where", "which", "who", "do", "does", "did", "it", "this", "that", "for", "with", "be", "can", "i", "me", "my",
}
_PREFIXES = ("وال", "بال", "كال", "فال", "لل", "ال")


def normalize(text: str) -> str:
    return _DIACRITICS.sub("", text).translate(_ALEF).translate(_DIGITS).casefold()


def tokens(text: str) -> list[str]:
    out: list[str] = []
    for raw in _TOKEN.findall(normalize(text)):
        word = raw
        for prefix in _PREFIXES:
            if word.startswith(prefix) and len(word) - len(prefix) >= 2:
                word = word[len(prefix):]
                break
        if len(word) > 1 and word not in _STOP:
            out.append(word)
    return out


@dataclass(frozen=True)
class Chunk:
    source_id: str
    title: str
    text: str
    order: int  # position inside its lesson, so passages read in order


def chunk(source_id: str, title: str, text: str, size: int = 1200) -> list[Chunk]:
    """Splits on paragraphs, packing them up to ~size characters; long paragraphs split on sentences."""
    parts: list[str] = []
    for paragraph in re.split(r"\n\s*\n", text.strip()):
        paragraph = paragraph.strip()
        if not paragraph:
            continue
        if len(paragraph) <= size:
            parts.append(paragraph)
            continue
        sentence_buffer = ""
        for sentence in re.split(r"(?<=[.!?؟。])\s+", paragraph):
            if sentence_buffer and len(sentence_buffer) + len(sentence) + 1 > size:
                parts.append(sentence_buffer)
                sentence_buffer = ""
            while len(sentence) > size:  # a single run-on sentence
                parts.append(sentence[:size])
                sentence = sentence[size:]
            sentence_buffer = f"{sentence_buffer} {sentence}".strip()
        if sentence_buffer:
            parts.append(sentence_buffer)
    chunks: list[Chunk] = []
    buffer = ""
    for part in parts:
        if buffer and len(buffer) + len(part) + 2 > size:
            chunks.append(Chunk(source_id, title, buffer, len(chunks)))
            buffer = ""
        buffer = f"{buffer}\n\n{part}".strip()
    if buffer:
        chunks.append(Chunk(source_id, title, buffer, len(chunks)))
    return chunks


def rank(query: str, chunks: list[Chunk], limit: int, k1: float = 1.4, b: float = 0.75) -> list[Chunk]:
    """BM25 over the given chunks. The lesson title counts as part of each chunk.

    Returns at most `limit` chunks with a positive score, best first. When nothing
    matches, returns an empty list and the caller decides how to answer.
    """
    if not chunks or limit <= 0:
        return []
    docs = [Counter(tokens(c.title) + tokens(c.text)) for c in chunks]
    lengths = [sum(d.values()) or 1 for d in docs]
    average = sum(lengths) / len(lengths)
    terms = set(tokens(query))
    if not terms:
        return []
    frequency = {t: sum(1 for d in docs if t in d) for t in terms}
    n = len(docs)
    scored: list[tuple[float, int]] = []
    for index, doc in enumerate(docs):
        score = 0.0
        for term in terms:
            tf = doc.get(term, 0)
            if not tf:
                continue
            idf = math.log(1 + (n - frequency[term] + 0.5) / (frequency[term] + 0.5))
            score += idf * tf * (k1 + 1) / (tf + k1 * (1 - b + b * lengths[index] / average))
        if score > 0:
            scored.append((score, index))
    scored.sort(key=lambda item: (-item[0], item[1]))
    return [chunks[index] for _, index in scored[:limit]]
