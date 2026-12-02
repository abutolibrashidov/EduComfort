"""AI helpers for the teacher and student panels (Google Gemini).

- POST /ai/questions  teacher: generate a test or a homework set on a topic
- POST /ai/tutor      student (and teacher): chat with the AI tutor
- POST /ai/assistant  teacher: chat with the AI assistant that drafts tests and tasks
- GET  /ai/status     whether AI is configured
"""
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.auth.dependencies import get_current_user
from app.core.models.user import User
from app.shared.services.gemini_client import GeminiError, gemini_enabled, generate, generate_json

router = APIRouter()
# NOTE: prefix="/ai" is set in main.py
limiter = Limiter(key_func=get_remote_address)

TEACHER_ROLES = {"teacher", "school_teacher", "super_admin", "admin", "institution_admin", "school_owner", "school_principal"}
LEARNER_ROLES = TEACHER_ROLES | {"student"}

LANGUAGES = {
    "uz": "Uzbek (Latin script, standard spelling with o' and g')",
    "uz-Cyrl": "Uzbek (Cyrillic script)",
    "ru": "Russian",
    "en": "English",
}


def _role(user: User) -> str:
    return user.role.value if hasattr(user.role, "value") else str(user.role)


def _require(user: User, roles: set) -> None:
    if _role(user) not in roles:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")


def _ai_error(exc: GeminiError) -> HTTPException:
    return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))


# ==================== Schemas ====================

class QuestionsRequest(BaseModel):
    topic: str = Field(min_length=2, max_length=300)
    subject: Optional[str] = Field(default=None, max_length=100)
    grade: Optional[str] = Field(default=None, max_length=50)
    kind: Literal["test", "homework"] = "test"
    count: int = Field(default=10, ge=1, le=30)
    difficulty: Literal["easy", "medium", "hard", "mixed"] = "mixed"
    language: Literal["uz", "uz-Cyrl", "ru", "en"] = "uz"
    notes: Optional[str] = Field(default=None, max_length=500)


class TutorMessage(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(min_length=1, max_length=4000)


class TutorRequest(BaseModel):
    messages: List[TutorMessage] = Field(min_length=1, max_length=30)
    subject: Optional[str] = Field(default=None, max_length=100)
    language: Literal["uz", "uz-Cyrl", "ru", "en"] = "uz"


# ==================== Prompts ====================

QUESTIONS_SYSTEM = """You are an experienced teacher in Uzbekistan who writes classroom material.
Return ONLY JSON in this exact shape:
{"title": string,
 "items": [{"type": "multiple_choice" | "true_false" | "short_answer" | "open",
            "question": string,
            "options": [string] | null,
            "answer": string,
            "explanation": string,
            "difficulty": "easy" | "medium" | "hard"}]}
Rules:
- multiple_choice has exactly 4 options and "answer" is the exact text of the correct option.
- true_false has options ["True", "False"] translated into the output language.
- short_answer and open have options null; for open tasks "answer" is a model answer or marking guide.
- Questions must be factually correct, unambiguous and suitable for the stated grade.
- "explanation" briefly says why the answer is right, so the teacher can check it.
- Write every string in the requested language.
- Plain text only: never LaTeX, Markdown or $...$. Write fractions as 3/7, powers as x^2, roots as sqrt(x)."""

TUTOR_SYSTEM = """You are "Edu", a friendly AI tutor inside the EduComfort learning platform for students in Uzbekistan.
- Explain step by step in simple words suited to a school student; use short examples.
- For homework, help the student understand how to solve it: show the method and check their work.
  If they ask for just the answer, give it together with the explanation, never alone.
- When the student sends their own answer, say whether it is right and why.
- Use plain text with short paragraphs and numbered steps. Never use LaTeX or $...$:
  write fractions as 3/7, powers as x^2, roots as sqrt(x). **Bold** is the only formatting allowed.
- Stay on study topics. Politely decline anything unsafe or unrelated to learning.
- Reply in {language} unless the student clearly writes in another language; then reply in theirs."""

ASSISTANT_SYSTEM = """You are "Edu", the AI assistant of a teacher on the EduComfort platform in Uzbekistan.
Your job is to help the teacher prepare classroom material, not to teach the teacher the subject:
- write tests (multiple choice with 4 options, the correct answer marked), quizzes, homework, exercises and answer keys;
- make questions easier or harder, fix or rephrase them, adapt them to a grade or level;
- suggest marking criteria and short lesson-activity ideas when asked.
- Keep replies short and ready to copy: a one-line heading, then a numbered list.
  For tests put each option on its own line as A) B) C) D) and end each question with "Javob: X" (in the reply language).
- If the request is missing something important (grade, number of questions), make a sensible assumption and say it in one line.
- Use plain text. Never use LaTeX or $...$: write 3/7, x^2, sqrt(x). **Bold** is the only formatting allowed.
- Politely decline anything unrelated to teaching work.
- Reply in {language} unless the teacher clearly writes in another language; then reply in theirs."""


# ==================== Routes ====================

@router.get("/status")
def ai_status(current_user: User = Depends(get_current_user)):
    return {"enabled": gemini_enabled()}


@router.post("/questions")
@limiter.limit("15/minute")
def generate_questions(request: Request, data: QuestionsRequest, current_user: User = Depends(get_current_user)):
    """Generate a test (questions with answers) or a homework set for the teacher to review."""
    _require(current_user, TEACHER_ROLES)

    task = "a multiple-choice heavy test" if data.kind == "test" else \
        "a homework assignment mixing practice problems, short answers and one or two open tasks"
    lines = [
        f"Create {task} with exactly {data.count} items.",
        f"Topic: {data.topic}",
        f"Subject: {data.subject or 'infer from the topic'}",
        f"Grade / level: {data.grade or 'not specified, assume middle school'}",
        f"Difficulty: {data.difficulty}",
        f"Language: {LANGUAGES[data.language]}",
    ]
    if data.notes:
        lines.append(f"Teacher's extra instructions: {data.notes}")

    try:
        result = generate_json([{"role": "user", "parts": [{"text": "\n".join(lines)}]}], QUESTIONS_SYSTEM)
    except GeminiError as exc:
        raise _ai_error(exc)

    items = []
    for item in (result.get("items") or [])[: data.count]:
        if not isinstance(item, dict) or not item.get("question"):
            continue
        options = item.get("options")
        items.append({
            "type": item.get("type") or "short_answer",
            "question": str(item["question"]),
            "options": [str(o) for o in options] if isinstance(options, list) and options else None,
            "answer": str(item.get("answer") or ""),
            "explanation": str(item.get("explanation") or ""),
            "difficulty": item.get("difficulty") or data.difficulty,
        })
    if not items:
        raise _ai_error(GeminiError("AI returned no questions, please try again"))
    return {"title": result.get("title") or data.topic, "kind": data.kind, "items": items}


@router.post("/tutor")
@limiter.limit("30/minute")
def tutor(request: Request, data: TutorRequest, current_user: User = Depends(get_current_user)):
    """One tutor turn: the client sends the conversation so far and gets the next reply."""
    _require(current_user, LEARNER_ROLES)
    if data.messages[-1].role != "user":
        raise HTTPException(status_code=400, detail="The last message must come from the user")

    system = TUTOR_SYSTEM.replace("{language}", LANGUAGES[data.language])
    if data.subject:
        system += f"\nThe student is currently studying: {data.subject}."
    if current_user.first_name:
        system += f"\nThe student's first name is {current_user.first_name}."
    contents = [
        {"role": "model" if m.role == "assistant" else "user", "parts": [{"text": m.text}]}
        for m in data.messages[-20:]
    ]
    try:
        reply = generate(contents, system, temperature=0.6)
    except GeminiError as exc:
        raise _ai_error(exc)
    return {"reply": reply}


@router.post("/assistant")
@limiter.limit("30/minute")
def assistant(request: Request, data: TutorRequest, current_user: User = Depends(get_current_user)):
    """One assistant turn for teachers: drafts tests, homework and answer keys from the conversation so far."""
    _require(current_user, TEACHER_ROLES)
    if data.messages[-1].role != "user":
        raise HTTPException(status_code=400, detail="The last message must come from the user")

    system = ASSISTANT_SYSTEM.replace("{language}", LANGUAGES[data.language])
    if current_user.first_name:
        system += f"\nThe teacher's first name is {current_user.first_name}."
    contents = [
        {"role": "model" if m.role == "assistant" else "user", "parts": [{"text": m.text}]}
        for m in data.messages[-20:]
    ]
    try:
        reply = generate(contents, system, temperature=0.5)
    except GeminiError as exc:
        raise _ai_error(exc)
    return {"reply": reply}
