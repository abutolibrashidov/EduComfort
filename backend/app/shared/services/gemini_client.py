"""Thin client for the Google Gemini REST API (generateContent).

Used by the /ai router: the teacher question generator and the student tutor.
"""
import json
import logging
from typing import Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

API_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
# Tried in order after GEMINI_MODEL when a model is overloaded (503) or retired (404)
FALLBACK_MODELS = ("gemini-3-flash-preview", "gemini-flash-lite-latest")

# The model that answered last; tried first next time so a busy model doesn't slow every request
_last_good: Optional[str] = None


class GeminiError(Exception):
    """The AI could not produce an answer (not configured, overloaded or bad output)."""


def gemini_enabled() -> bool:
    return bool(settings.GEMINI_API_KEY)


def generate(contents: list[dict], system: str, as_json: bool = False, temperature: float = 0.7) -> str:
    """Run one generateContent call and return the reply text.

    `contents` is Gemini's [{"role": "user"|"model", "parts": [{"text": ...}]}] list.
    """
    if not gemini_enabled():
        raise GeminiError("AI is not configured")

    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": contents,
        "generationConfig": {"temperature": temperature, "maxOutputTokens": 8192},
    }
    if as_json:
        body["generationConfig"]["responseMimeType"] = "application/json"

    global _last_good
    models = [settings.GEMINI_MODEL] + [m for m in FALLBACK_MODELS if m != settings.GEMINI_MODEL]
    if _last_good in models:
        models.remove(_last_good)
        models.insert(0, _last_good)
    last_error: Optional[str] = None
    with httpx.Client(timeout=90) as client:
        for model in models:
            try:
                res = client.post(
                    API_URL.format(model=model),
                    headers={"x-goog-api-key": settings.GEMINI_API_KEY},
                    json=body,
                )
            except httpx.HTTPError as exc:
                last_error = f"{model}: {exc}"
                continue
            if res.status_code in (404, 429, 500, 503):
                last_error = f"{model}: HTTP {res.status_code}"
                continue
            if res.status_code != 200:
                logger.error("Gemini %s failed: %s %s", model, res.status_code, res.text[:300])
                raise GeminiError(f"AI request failed ({res.status_code})")
            try:
                parts = res.json()["candidates"][0]["content"]["parts"]
                text = "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
            except (KeyError, IndexError, ValueError):
                last_error = f"{model}: empty response"
                continue
            if text:
                _last_good = model
                return text
            last_error = f"{model}: empty response"

    logger.warning("Gemini unavailable: %s", last_error)
    raise GeminiError("AI is busy right now, please try again")


def generate_json(contents: list[dict], system: str, temperature: float = 0.7) -> dict:
    text = generate(contents, system, as_json=True, temperature=temperature)
    # Some models still wrap JSON in a ```json fence
    text = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError as exc:
        raise GeminiError("AI returned an unreadable answer, please try again") from exc
