from __future__ import annotations

import asyncio
import json
import os
import random
import sqlite3
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
FIREBASE_SERVICE_ACCOUNT = os.getenv("FIREBASE_SERVICE_ACCOUNT", "")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./server_api.db")
GROQ_MODEL = os.getenv("GROQ_MODEL", "llama-3.1-8b-instant")

app = FastAPI(title="AdaptiveStudy API")

CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:8000,http://127.0.0.1:8000,http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["*"],
)

firebase_admin = None
firebase_auth = None
firebase_initialized = False

if FIREBASE_SERVICE_ACCOUNT:
    try:
        import firebase_admin as _firebase_admin
        from firebase_admin import auth as _firebase_auth
        from firebase_admin import credentials as _credentials

        if not _firebase_admin._apps:
            _firebase_admin.initialize_app(_credentials.Certificate(FIREBASE_SERVICE_ACCOUNT))
        firebase_admin = _firebase_admin
        firebase_auth = _firebase_auth
        firebase_initialized = True
    except Exception:
        firebase_admin = None
        firebase_auth = None
        firebase_initialized = False


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def resolve_sqlite_path(database_url: str) -> str:
    if database_url.startswith("sqlite:///"):
        return os.path.abspath(database_url.replace("sqlite:///", "", 1))
    return os.path.abspath("server_api.db")


SQLITE_PATH = resolve_sqlite_path(DATABASE_URL)


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(SQLITE_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def json_text(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def safe_json(value: Any, default: Any = None) -> Any:
    if value is None:
        return default
    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return default
        try:
            return json.loads(stripped)
        except Exception:
            return default
    if isinstance(value, (dict, list, int, float, bool)):
        return value
    try:
        return json.loads(value)
    except Exception:
        return default


def coerce_evaluations_list(value: Any) -> List[Dict[str, Any]]:
    parsed = safe_json(value, [])
    if isinstance(parsed, list):
        return [item for item in parsed if isinstance(item, dict)]
    if isinstance(parsed, dict):
        return [item for item in parsed.values() if isinstance(item, dict)]
    return []


def ensure_tables() -> None:
    with get_conn() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                uid TEXT PRIMARY KEY,
                email TEXT,
                display_name TEXT,
                photo_url TEXT,
                auth_mode TEXT,
                profile_json TEXT,
                session_json TEXT,
                updated_at TEXT,
                created_at TEXT
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                session_id TEXT PRIMARY KEY,
                uid TEXT NOT NULL,
                subject TEXT,
                reason TEXT,
                note TEXT,
                status TEXT,
                diagnostic_json TEXT,
                lesson_plan_json TEXT,
                topic_progress_json TEXT,
                prep_json TEXT,
                grand_test_json TEXT,
                final_json TEXT,
                created_at TEXT,
                updated_at TEXT
            )
            """
        )

        cursor.execute("PRAGMA table_info(users)")
        existing_columns = {row[1] for row in cursor.fetchall()}
        for column_name, column_type in (
            ("display_name", "TEXT"),
            ("photo_url", "TEXT"),
            ("auth_mode", "TEXT"),
            ("profile_json", "TEXT"),
            ("session_json", "TEXT"),
            ("updated_at", "TEXT"),
            ("created_at", "TEXT"),
        ):
            if column_name not in existing_columns:
                cursor.execute(f"ALTER TABLE users ADD COLUMN {column_name} {column_type}")

        cursor.execute("PRAGMA table_info(sessions)")
        existing_session_columns = {row[1] for row in cursor.fetchall()}
        for column_name, column_type in (
            ("subject", "TEXT"),
            ("reason", "TEXT"),
            ("note", "TEXT"),
            ("status", "TEXT"),
            ("diagnostic_json", "TEXT"),
            ("lesson_plan_json", "TEXT"),
            ("topic_progress_json", "TEXT"),
            ("prep_json", "TEXT"),
            ("grand_test_json", "TEXT"),
            ("final_json", "TEXT"),
            ("evaluations_json", "TEXT"),
            ("created_at", "TEXT"),
            ("updated_at", "TEXT"),
        ):
            if column_name not in existing_session_columns:
                cursor.execute(f"ALTER TABLE sessions ADD COLUMN {column_name} {column_type}")

        conn.commit()


ensure_tables()


class AuthSyncRequest(BaseModel):
    firebaseUid: str
    email: Optional[str] = None
    displayName: Optional[str] = None
    photoURL: Optional[str] = None
    authMode: Optional[str] = None
    profile: Dict[str, Any] = Field(default_factory=dict)
    session: Dict[str, Any] = Field(default_factory=dict)


class GenerateRequest(BaseModel):
    uid: str
    sessionId: str
    subject: str
    reason: str
    note: Optional[str] = ""
    diagnostic: Optional[List[Dict[str, Any]]] = None
    topicTitle: Optional[str] = None
    topicIndex: Optional[int] = None
    chatHistory: Optional[List[Dict[str, str]]] = None
    lessonChapters: Optional[List[Any]] = None
    message: Optional[str] = ""


class TopicProgressRequest(BaseModel):
    uid: str
    topicTitle: str
    completed: bool = True
    score: Optional[int] = None
    maxScore: Optional[int] = None
    answered: Optional[int] = None
    total: Optional[int] = None
    summary: Optional[str] = None
    strengths: List[str] = Field(default_factory=list)
    weaknesses: List[str] = Field(default_factory=list)
    durationMs: Optional[int] = None


class AttemptRecordRequest(BaseModel):
    uid: str
    type: str
    name: str
    score: int = 0
    maxScore: int = 0
    answered: int = 0
    total: int = 0
    summary: str = ""
    strengths: List[str] = Field(default_factory=list)
    weaknesses: List[str] = Field(default_factory=list)
    metadata: Dict[str, Any] = Field(default_factory=dict)


class CompletionRequest(BaseModel):
    uid: str
    finalScore: int
    grandScore: Optional[int] = None
    grandMaxScore: Optional[int] = None
    grandAnswered: Optional[int] = 0
    grandTotal: Optional[int] = 0
    recommendations: List[str] = Field(default_factory=list)
    evaluation: Dict[str, Any] = Field(default_factory=dict)


SYSTEM_PROMPTS = {
    "diagnostic": (
        "You write adaptive diagnostic multiple-choice questions for the given subject. "
        "Return strict JSON only with this shape: {\"questions\":[{\"prompt\":string,\"options\":[string,string,string,string],\"answerIndex\":number,\"explanation\":string,\"difficulty\":string}]}. "
        "Generate exactly 10 questions, balanced from easy to moderate. "
        "Each question must test a different concept. All four options must be specific to that question — never reuse the same option text across questions."
    ),
    "lesson_foundation": (
        "You are a curriculum designer for beginners. Return strict JSON only with this shape: "
        "{\"depth\":\"foundation\",\"chapters\":[{\"title\":string,\"focus\":string,\"takeaway\":string,\"practice\":[string,string]}],\"summary\":string}. "
        "Create 3 chapters, clear prerequisites, short explanations, and gentle pacing. "
        "Use correct English spelling for subject and chapter names."
    ),
    "lesson_intermediate": (
        "You are a curriculum designer for intermediate learners. Return strict JSON only with this shape: "
        "{\"depth\":\"intermediate\",\"chapters\":[{\"title\":string,\"focus\":string,\"takeaway\":string,\"practice\":[string,string]}],\"summary\":string}. "
        "Create 4 chapters, emphasize application, examples, and short checks for understanding. "
        "Use correct English spelling for subject and chapter names."
    ),
    "lesson_advanced": (
        "You are a curriculum designer for advanced learners. Return strict JSON only with this shape: "
        "{\"depth\":\"advanced\",\"chapters\":[{\"title\":string,\"focus\":string,\"takeaway\":string,\"practice\":[string,string]}],\"summary\":string}. "
        "Create 4 chapters, emphasize edge cases, synthesis, and real-world transfer. "
        "Use correct English spelling for subject and chapter names."
    ),
    "prep": (
        "You are an empathetic study coach. Keep replies short, concrete, and actionable. "
        "Use one example, one analogy, and one next step. Avoid long lectures."
    ),
    "topic_quiz": (
        "You write chapter-level multiple-choice quizzes for the given academic subject. "
        "Return strict JSON only with this shape: "
        "{\"topicTitle\":string,\"questions\":[{\"prompt\":string,\"options\":[string,string,string,string],\"answerIndex\":number,\"explanation\":string}]}. "
        "Generate exactly 6 questions. Each question must be unique (different scenario, concept, or skill). "
        "All four options must be concrete answers specific to that question — never repeat the same option text in another question. "
        "Use real terminology for the subject (e.g. for NLP: tokenization, embeddings, attention, transformers). "
        "Never use placeholder labels like 'distractor A', 'best option', or 'option B'."
    ),
    "grand_quiz_batch": (
        "You write multiple-choice exam questions for ONE chapter of a cumulative final test. "
        "Return strict JSON only: "
        "{\"questions\":[{\"prompt\":string,\"options\":[string,string,string,string],\"answerIndex\":number,\"explanation\":string,\"difficulty\":string}]}. "
        "Each question must be unique with distinct scenarios and vocabulary. "
        "All four options must be concrete answers for that question only — do not reuse option text across questions. "
        "Use subject-specific terminology. Never use meta-labels like 'distractor', 'core idea from', or 'option A'. "
        "Vary types: definition, application, comparison, debugging a common mistake."
    ),
}

PLACEHOLDER_MCQ_MARKERS = (
    "unrelated distractor",
    "off-topic distractor",
    "core idea from",
    "related but weaker idea",
    "grand test option",
    "best option",
    "good option",
    "needs work",
    "which idea best matches",
)


def extract_bearer_token(request: Request) -> Optional[str]:
    authorization = request.headers.get("authorization", "")
    if authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip()
    return None


async def resolve_uid(request: Request, payload_uid: Optional[str] = None) -> str:
    token = extract_bearer_token(request)
    if firebase_initialized and token:
        try:
            decoded = firebase_auth.verify_id_token(token)
            verified_uid = decoded.get("uid")
            if payload_uid and payload_uid != verified_uid:
                raise HTTPException(status_code=403, detail="Token UID does not match request UID")
            return verified_uid
        except Exception as exc:
            if payload_uid:
                return payload_uid
            raise HTTPException(status_code=401, detail=f"Firebase token verification failed: {exc}") from exc

    if payload_uid:
        return payload_uid

    raise HTTPException(status_code=401, detail="Missing authentication context")


async def groq_chat(
    system_prompt: str,
    messages: List[Dict[str, str]],
    *,
    max_tokens: int = 1200,
    temperature: float = 0.35,
    timeout: float = 90.0,
) -> str:
    if not GROQ_API_KEY:
        raise HTTPException(status_code=500, detail="Groq API key not configured")

    payload = {
        "model": GROQ_MODEL,
        "messages": [{"role": "system", "content": system_prompt}] + messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    headers = {
        "Authorization": f"Bearer {GROQ_API_KEY}",
        "Content-Type": "application/json",
    }

    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.post("https://api.groq.com/openai/v1/chat/completions", headers=headers, json=payload)
        if response.status_code >= 400:
            raise HTTPException(status_code=502, detail=f"Groq API error: {response.text[:200]}")
        data = response.json()

    try:
        return data["choices"][0]["message"]["content"].strip()
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Groq response missing content") from exc


async def groq_chat_with_retry(
    system_prompt: str,
    messages: List[Dict[str, str]],
    *,
    max_tokens: int = 1200,
    temperature: float = 0.5,
    timeout: float = 90.0,
    retries: int = 2,
) -> str:
    last_error: Optional[Exception] = None
    for attempt in range(retries + 1):
        try:
            return await groq_chat(
                system_prompt,
                messages,
                max_tokens=max_tokens,
                temperature=temperature + (0.08 * attempt),
                timeout=timeout,
            )
        except Exception as exc:
            last_error = exc
            if attempt < retries:
                await asyncio.sleep(2.0 * (attempt + 1))
    if isinstance(last_error, HTTPException):
        raise last_error
    raise HTTPException(status_code=502, detail=f"Groq request failed after retries: {last_error}")


def parse_model_json(text: str) -> Dict[str, Any]:
    stripped = text.strip()
    if stripped.startswith("```"):
        stripped = stripped.strip("`")
        if stripped.startswith("json"):
            stripped = stripped[4:].strip()

    try:
        parsed = json.loads(stripped)
        if isinstance(parsed, list):
            return {"questions": parsed}
        if isinstance(parsed, dict):
            if isinstance(parsed.get("questions"), list):
                return parsed
            if isinstance(parsed.get("quiz"), list):
                return {"questions": parsed["quiz"]}
            if isinstance(parsed.get("items"), list):
                return {"questions": parsed["items"]}
            return parsed
    except Exception:
        pass

    start = stripped.find("{")
    end = stripped.rfind("}")
    if start >= 0 and end > start:
        try:
            parsed = json.loads(stripped[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass

    arr_start = stripped.find("[")
    arr_end = stripped.rfind("]")
    if arr_start >= 0 and arr_end > arr_start:
        try:
            parsed = json.loads(stripped[arr_start : arr_end + 1])
            if isinstance(parsed, list):
                return {"questions": parsed}
        except Exception:
            pass

    return {}


def normalize_questions(
    raw: Dict[str, Any],
    target_count: int,
    fallback_title: str,
    *,
    pad_to_target: bool = False,
) -> Dict[str, Any]:
    questions = raw.get("questions") if isinstance(raw, dict) else None
    if not isinstance(questions, list):
        questions = []

    normalized: List[Dict[str, Any]] = []
    for index, question in enumerate(questions[: target_count * 2]):
        if not isinstance(question, dict):
            continue
        options = question.get("options") or []
        if not isinstance(options, list):
            options = []
        options = [str(option).strip() for option in options if str(option).strip()][:4]
        if len(options) < 4:
            continue
        prompt = str(question.get("prompt") or "").strip()
        if not prompt:
            continue
        normalized.append(
            {
                "prompt": prompt,
                "options": options,
                "answerIndex": max(0, min(int(question.get("answerIndex", 0)), 3)),
                "explanation": str(question.get("explanation") or ""),
                "difficulty": str(question.get("difficulty") or "medium"),
            }
        )
        if len(normalized) >= target_count:
            break

    if pad_to_target:
        while len(normalized) < target_count:
            index = len(normalized)
            normalized.append(
                {
                    "prompt": f"{fallback_title} question {index + 1}",
                    "options": [
                        f"{fallback_title} option A",
                        f"{fallback_title} option B",
                        f"{fallback_title} option C",
                        f"{fallback_title} option D",
                    ],
                    "answerIndex": 0,
                    "explanation": f"Placeholder for {fallback_title.lower()}.",
                    "difficulty": "medium",
                }
            )

    return {"questions": normalized}


def is_placeholder_mcq(question: Dict[str, Any]) -> bool:
    blob = " ".join(
        [str(question.get("prompt") or "")]
        + [str(option) for option in (question.get("options") or [])]
    ).lower()
    return any(marker in blob for marker in PLACEHOLDER_MCQ_MARKERS)


def questions_are_low_quality(questions: List[Dict[str, Any]], *, target_count: int = 25) -> bool:
    if len(questions) < max(1, target_count // 2):
        return True
    placeholder_count = sum(1 for question in questions if is_placeholder_mcq(question))
    return placeholder_count >= max(2, len(questions) // 2)


def find_chapter_context(
    lesson_chapters: Optional[List[Any]],
    topic_title: str,
    subject: str,
) -> Dict[str, str]:
    for chapter in lesson_chapters or []:
        if isinstance(chapter, dict):
            title = str(chapter.get("title") or "").strip()
            if title and title.lower() == topic_title.strip().lower():
                return {
                    "title": title,
                    "focus": str(chapter.get("focus") or title).strip(),
                    "takeaway": str(chapter.get("takeaway") or f"Master {title} in {subject}.").strip(),
                }
    return {
        "title": topic_title,
        "focus": topic_title,
        "takeaway": f"Master {topic_title} in {subject}.",
    }


async def fetch_ai_mcq_batch(
    system_prompt: str,
    user_prompt: str,
    count: int,
    context_label: str,
    *,
    temperature: float = 0.55,
) -> List[Dict[str, Any]]:
    if count <= 0:
        return []

    min_acceptable = max(1, count - 1)
    for attempt in range(3):
        try:
            content = await groq_chat_with_retry(
                system_prompt,
                [{"role": "user", "content": user_prompt}],
                max_tokens=min(4500, 450 * count + 800),
                temperature=temperature + (0.1 * attempt),
                timeout=120.0,
                retries=1,
            )
            parsed = parse_model_json(content)
            normalized = normalize_questions(parsed, count, context_label, pad_to_target=False)
            valid = [
                question
                for question in normalized["questions"]
                if len(question.get("options") or []) >= 4 and not is_placeholder_mcq(question)
            ]
            if len(valid) >= min_acceptable:
                return valid[:count]
        except Exception:
            if attempt < 2:
                await asyncio.sleep(2.5 * (attempt + 1))
    return []


def shuffle_mcq_options(question: Dict[str, Any]) -> Dict[str, Any]:
    options = list(question.get("options") or [])
    if len(options) < 4:
        return question
    correct_index = int(question.get("answerIndex", 0))
    correct_index = max(0, min(correct_index, len(options) - 1))
    correct_answer = options[correct_index]
    random.shuffle(options)
    return {
        **question,
        "options": options,
        "answerIndex": options.index(correct_answer),
    }


def normalize_chapter_list(lesson_chapters: Optional[List[Any]], subject: str) -> List[Dict[str, str]]:
    chapters: List[Dict[str, str]] = []
    for chapter in lesson_chapters or []:
        if isinstance(chapter, dict):
            title = str(chapter.get("title") or chapter.get("focus") or subject).strip()
            focus = str(chapter.get("focus") or title).strip()
            takeaway = str(chapter.get("takeaway") or f"Apply {focus} in realistic {subject} scenarios.").strip()
        else:
            title = str(chapter).strip()
            focus = title
            takeaway = f"Build understanding of {focus} before moving on."
        chapters.append({"title": title, "focus": focus, "takeaway": takeaway})
    if not chapters:
        chapters.append(
            {
                "title": f"{subject} fundamentals",
                "focus": f"core concepts in {subject}",
                "takeaway": f"Solidify the foundation of {subject}.",
            }
        )
    return chapters


def build_grand_chapter_questions(
    chapter: Dict[str, str],
    subject: str,
    count: int,
    *,
    template_offset: int = 0,
) -> List[Dict[str, Any]]:
    title = chapter["title"]
    focus = chapter["focus"]
    takeaway = chapter["takeaway"]
    templates = [
        {
            "prompt": f"In {subject}, which example best shows {focus} within \"{title}\"?",
            "options": [
                f"Using {focus} to solve a typical problem from {title}",
                f"Applying a rule that contradicts {focus}",
                f"Skipping {focus} and guessing from unrelated formulas",
                f"Treating {title} as unrelated to the rest of {subject}",
            ],
            "answerIndex": 0,
            "explanation": takeaway,
        },
        {
            "prompt": f"What is the most accurate statement about {focus}?",
            "options": [
                f"It is a central idea learners must master in {title}",
                f"It is optional trivia never used in practice",
                f"It means memorizing steps without understanding why they work",
                f"It only appears in history, not in problem solving",
            ],
            "answerIndex": 0,
            "explanation": takeaway,
        },
        {
            "prompt": f"A classmate struggles with \"{title}\". What advice reflects good understanding of {focus}?",
            "options": [
                f"Walk through one concrete example step by step using {focus}",
                f"Memorize final answers from a different chapter",
                f"Avoid practice until the grand test",
                f"Assume {focus} will not appear on assessments",
            ],
            "answerIndex": 0,
            "explanation": takeaway,
        },
        {
            "prompt": f"Which mistake is most common when working with {focus}?",
            "options": [
                f"Applying {focus} without checking assumptions or prerequisites",
                f"Connecting the idea to earlier topics in {subject}",
                f"Explaining the concept in your own words with an example",
                f"Practicing a variety of problems that use {focus}",
            ],
            "answerIndex": 0,
            "explanation": takeaway,
        },
        {
            "prompt": f"Why does {focus} matter for mastering {subject} overall?",
            "options": [
                f"It supports later topics that build on {title}",
                f"It is isolated and never referenced again",
                f"It replaces every other skill in {subject}",
                f"It only matters for written definitions, not application",
            ],
            "answerIndex": 0,
            "explanation": takeaway,
        },
    ]

    questions: List[Dict[str, Any]] = []
    for index in range(count):
        template = templates[(template_offset + index) % len(templates)]
        difficulty = "easy" if index % 3 == 0 else "medium" if index % 3 == 1 else "hard"
        questions.append(
            shuffle_mcq_options(
                {
                    "prompt": template["prompt"],
                    "options": template["options"],
                    "answerIndex": template["answerIndex"],
                    "explanation": template["explanation"],
                    "difficulty": difficulty,
                }
            )
        )
    return questions


def build_grand_fallback(subject: str, lesson_chapters: Optional[List[Any]]) -> Dict[str, Any]:
    chapters = normalize_chapter_list(lesson_chapters, subject)
    target_count = 25
    base_count = target_count // len(chapters)
    remainder = target_count % len(chapters)
    questions: List[Dict[str, Any]] = []
    template_offset = 0

    for index, chapter in enumerate(chapters):
        count = base_count + (1 if index < remainder else 0)
        if count <= 0:
            continue
        batch = build_grand_chapter_questions(chapter, subject, count, template_offset=template_offset)
        questions.extend(batch)
        template_offset += count

    return {"questions": questions[:target_count]}


async def generate_grand_questions_ai(
    subject: str,
    reason: str,
    note: str,
    lesson_chapters: Optional[List[Any]],
) -> tuple[List[Dict[str, Any]], str]:
    chapters = normalize_chapter_list(lesson_chapters, subject)
    target_count = 25
    base_count = target_count // len(chapters)
    remainder = target_count % len(chapters)
    collected: List[Dict[str, Any]] = []

    for index, chapter in enumerate(chapters):
        batch_size = base_count + (1 if index < remainder else 0)
        if batch_size <= 0:
            continue

        user_prompt = (
            f"Subject: {subject}\n"
            f"Chapter title: {chapter['title']}\n"
            f"Chapter focus: {chapter['focus']}\n"
            f"Chapter takeaway: {chapter['takeaway']}\n"
            f"Learner reason: {reason}\n"
            f"Context note: {note or ''}\n"
            f"Generate exactly {batch_size} multiple-choice questions for this chapter only.\n"
            "Each question must use different wording and unique answer options.\n"
            "Return JSON only."
        )
        batch_questions = await fetch_ai_mcq_batch(
            SYSTEM_PROMPTS["grand_quiz_batch"],
            user_prompt,
            batch_size,
            chapter["title"],
        )
        collected.extend(batch_questions[:batch_size])

    if len(collected) < target_count:
        missing = target_count - len(collected)
        user_prompt = (
            f"Subject: {subject}\n"
            f"Chapters: {json_text(chapters)}\n"
            f"Learner reason: {reason}\n"
            f"Context note: {note or ''}\n"
            f"Generate exactly {missing} additional cumulative-review multiple-choice questions across these chapters.\n"
            "Each question must be unique with distinct options. Return JSON only."
        )
        extra = await fetch_ai_mcq_batch(
            SYSTEM_PROMPTS["grand_quiz_batch"],
            user_prompt,
            missing,
            subject,
            temperature=0.65,
        )
        collected.extend(extra[:missing])

    source = "ai" if len(collected) >= target_count else "mixed"
    if len(collected) < max(20, target_count - 5):
        fallback = build_grand_fallback(subject, lesson_chapters)["questions"]
        collected.extend(fallback[len(collected) : target_count])
        source = "fallback" if len(collected) >= target_count else "mixed"

    return collected[:target_count], source


def build_diagnostic_fallback(subject: str, reason: str, note: str) -> Dict[str, Any]:
    focus_lines = [
        f"What is your current comfort level with {subject}?",
        f"How quickly could you explain a core idea from {subject} to someone else?",
        f"How familiar are you with the main tools or concepts in {subject}?",
        f"Can you connect {subject} to a practical example or project?",
    ]
    if reason:
        focus_lines.append(f"How does your goal of {reason.lower()} change what you need to learn first?")
    if note:
        focus_lines.append(f"What specific challenge in {subject} matters most for: {note}?")

    prompts = (focus_lines * 3)[:10]
    questions: List[Dict[str, Any]] = []
    for index, prompt in enumerate(prompts):
        questions.append(
            {
                "prompt": f"{prompt} [{index + 1}]",
                "options": [
                    f"Strong understanding of {subject}",
                    f"Some familiarity with {subject}",
                    f"Need a refresher in {subject}",
                    f"No prior exposure to {subject}",
                ],
                "answerIndex": 0,
                "difficulty": "easy" if index < 3 else "medium",
                "explanation": f"This question sizes your starting point in {subject} before the lesson plan begins.",
            }
        )

    return {"questions": questions}


def upsert_user(uid: str, email: Optional[str], display_name: Optional[str], photo_url: Optional[str], auth_mode: Optional[str], profile: Dict[str, Any], session: Dict[str, Any]) -> None:
    now = utc_now()
    with get_conn() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO users (uid, email, display_name, photo_url, auth_mode, profile_json, session_json, updated_at, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(uid) DO UPDATE SET
              email=excluded.email,
              display_name=excluded.display_name,
              photo_url=excluded.photo_url,
              auth_mode=excluded.auth_mode,
              profile_json=excluded.profile_json,
              session_json=excluded.session_json,
              updated_at=excluded.updated_at
            """,
            (uid, email, display_name, photo_url, auth_mode, json_text(profile), json_text(session), now, now),
        )
        conn.commit()


def load_session(uid: str, session_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM sessions WHERE uid = ? AND session_id = ?", (uid, session_id))
        row = cursor.fetchone()
        return dict(row) if row else None


def upsert_session(uid: str, session_id: str, patch: Dict[str, Any]) -> Dict[str, Any]:
    existing = load_session(uid, session_id)
    now = utc_now()
    base = {
        "session_id": session_id,
        "uid": uid,
        "subject": None,
        "reason": None,
        "note": None,
        "status": "created",
        "diagnostic_json": json_text([]),
        "lesson_plan_json": json_text({}),
        "topic_progress_json": json_text([]),
        "prep_json": json_text({}),
        "grand_test_json": json_text({}),
        "final_json": json_text({}),
        "evaluations_json": json_text([]),
        "created_at": now,
        "updated_at": now,
    }
    if existing:
        base.update(existing)

    base.update(patch)
    base["updated_at"] = now

    with get_conn() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO sessions (
              session_id, uid, subject, reason, note, status,
              diagnostic_json, lesson_plan_json, topic_progress_json,
              prep_json, grand_test_json, final_json, evaluations_json,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(session_id) DO UPDATE SET
              uid=excluded.uid,
              subject=excluded.subject,
              reason=excluded.reason,
              note=excluded.note,
              status=excluded.status,
              diagnostic_json=excluded.diagnostic_json,
              lesson_plan_json=excluded.lesson_plan_json,
              topic_progress_json=excluded.topic_progress_json,
              prep_json=excluded.prep_json,
              grand_test_json=excluded.grand_test_json,
              final_json=excluded.final_json,
              evaluations_json=excluded.evaluations_json,
              updated_at=excluded.updated_at
            """,
            (
                base["session_id"],
                base["uid"],
                base.get("subject"),
                base.get("reason"),
                base.get("note"),
                base.get("status"),
                base.get("diagnostic_json"),
                base.get("lesson_plan_json"),
                base.get("topic_progress_json"),
                base.get("prep_json"),
                base.get("grand_test_json"),
                base.get("final_json"),
                base.get("evaluations_json"),
                base.get("created_at"),
                base.get("updated_at"),
            ),
        )
        conn.commit()

    return load_session(uid, session_id) or base


def append_evaluation(uid: str, session_id: str, record: Dict[str, Any]) -> List[Dict[str, Any]]:
    session = load_session(uid, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    evaluations = coerce_evaluations_list(session.get("evaluations_json"))
    entry = {**record, "completedAt": record.get("completedAt") or utc_now()}
    evaluations.append(entry)
    upsert_session(uid, session_id, {"evaluations_json": json_text(evaluations)})
    return evaluations


def decode_session(row: sqlite3.Row | Dict[str, Any]) -> Dict[str, Any]:
    data = dict(row)
    data["diagnostic"] = safe_json(data.pop("diagnostic_json", []), [])
    data["lessonPlan"] = safe_json(data.pop("lesson_plan_json", {}), {})
    data["topicProgress"] = safe_json(data.pop("topic_progress_json", []), [])
    data["prep"] = safe_json(data.pop("prep_json", {}), {})
    data["grandTest"] = safe_json(data.pop("grand_test_json", {}), {})
    data["final"] = safe_json(data.pop("final_json", {}), {})
    data["evaluations"] = coerce_evaluations_list(data.pop("evaluations_json", []))
    return data


@app.get("/health")
async def health() -> Dict[str, Any]:
    return {
        "ok": True,
        "groqConfigured": bool(GROQ_API_KEY),
        "firebaseVerificationConfigured": firebase_initialized,
        "database": SQLITE_PATH,
        "model": GROQ_MODEL,
    }


@app.post("/api/auth/sync")
async def auth_sync(request: Request, payload: AuthSyncRequest) -> Dict[str, Any]:
    uid = await resolve_uid(request, payload.firebaseUid)
    if uid != payload.firebaseUid:
        raise HTTPException(status_code=403, detail="Authenticated UID mismatch")

    upsert_user(
        uid=payload.firebaseUid,
        email=payload.email,
        display_name=payload.displayName,
        photo_url=payload.photoURL,
        auth_mode=payload.authMode,
        profile=payload.profile,
        session=payload.session,
    )
    return {"ok": True, "uid": payload.firebaseUid, "verified": firebase_initialized}


@app.get("/api/users/{uid}/progress")
async def user_progress(request: Request, uid: str) -> Dict[str, Any]:
    await resolve_uid(request, uid)
    with get_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM sessions WHERE uid = ? ORDER BY updated_at DESC", (uid,))
        sessions = [decode_session(row) for row in cursor.fetchall()]
    return {"ok": True, "uid": uid, "sessions": sessions}


@app.post("/api/generate/diagnostic-questions")
async def generate_diagnostic(request: Request, payload: GenerateRequest) -> Dict[str, Any]:
    uid = await resolve_uid(request, payload.uid)
    user_prompt = (
        f"Subject: {payload.subject}\n"
        f"Reason: {payload.reason}\n"
        f"Context note: {payload.note or ''}\n"
        "Generate exactly 10 diagnostic multiple-choice questions.\n"
        "Each question must probe a different concept or skill level.\n"
        "Return JSON only."
    )
    source = "ai"
    ai_questions = await fetch_ai_mcq_batch(
        SYSTEM_PROMPTS["diagnostic"],
        user_prompt,
        10,
        f"{payload.subject} diagnostic",
    )
    if len(ai_questions) < 8:
        ai_questions = await fetch_ai_mcq_batch(
            SYSTEM_PROMPTS["diagnostic"],
            user_prompt + "\nUse more specific subject vocabulary. Return JSON only.",
            10,
            f"{payload.subject} diagnostic",
            temperature=0.65,
        )
    if len(ai_questions) < 8:
        source = "fallback"
        questions = build_diagnostic_fallback(payload.subject, payload.reason, payload.note or "")
    else:
        questions = {"questions": ai_questions[:10]}

    session = upsert_session(
        uid,
        payload.sessionId,
        {
            "subject": payload.subject,
            "reason": payload.reason,
            "note": payload.note,
            "status": "diagnostic-ready",
            "diagnostic_json": json_text(questions),
        },
    )
    decoded_session = decode_session(session) if session else {}
    return {"ok": True, "session": decoded_session, "questions": questions["questions"], "questionSource": source}


@app.post("/api/generate/lesson-plan")
async def generate_lesson_plan(request: Request, payload: GenerateRequest) -> Dict[str, Any]:
    uid = await resolve_uid(request, payload.uid)
    score = sum(int(item.get("score", 0)) for item in (payload.diagnostic or []))
    if score >= 18:
        depth_key = "lesson_advanced"
    elif score >= 10:
        depth_key = "lesson_intermediate"
    else:
        depth_key = "lesson_foundation"

    user_prompt = (
        f"Subject: {payload.subject}\n"
        f"Reason: {payload.reason}\n"
        f"Context note: {payload.note or ''}\n"
        f"Diagnostic score: {score}\n"
        "Return JSON only."
    )
    try:
        content = await groq_chat(SYSTEM_PROMPTS[depth_key], [{"role": "user", "content": user_prompt}])
        parsed = parse_model_json(content)
    except Exception:
        parsed = {}

    chapters = parsed.get("chapters") if isinstance(parsed, dict) else None
    if not isinstance(chapters, list) or not chapters:
        fallback_chapters = payload.lessonChapters or []
        chapters = []
        for index, chapter in enumerate(fallback_chapters[:4]):
            if isinstance(chapter, dict):
                title = str(chapter.get("title") or f"Chapter {index + 1}")
                focus = str(chapter.get("focus") or title)
            else:
                title = str(chapter)
                focus = title
            chapters.append(
                {
                    "title": title,
                    "focus": focus,
                    "takeaway": f"Build understanding of {focus} before moving on.",
                    "practice": [f"Explain {focus} in your own words", f"Apply {focus} to one short example"],
                }
            )
    if not chapters:
        chapters = [
            {
                "title": f"{payload.subject} foundation",
                "focus": "core ideas",
                "takeaway": "Build the base before moving deeper.",
                "practice": ["Review the main idea", "Answer a short applied question"],
            }
        ]

    lesson_plan = {
        "depth": parsed.get("depth") if isinstance(parsed, dict) and parsed.get("depth") else depth_key.split("_", 1)[1],
        "summary": parsed.get("summary") if isinstance(parsed, dict) else "",
        "chapters": chapters,
    }
    topic_progress = [
        {"title": chapter.get("title", f"Chapter {index + 1}"), "completed": False, "score": 0, "maxScore": 0}
        for index, chapter in enumerate(chapters)
    ]
    session = upsert_session(
        uid,
        payload.sessionId,
        {
            "subject": payload.subject,
            "reason": payload.reason,
            "note": payload.note,
            "status": "lesson-ready",
            "diagnostic_json": json_text(payload.diagnostic or []),
            "lesson_plan_json": json_text(lesson_plan),
            "topic_progress_json": json_text(topic_progress),
        },
    )
    return {"ok": True, "session": session, "lessonPlan": lesson_plan, "topicProgress": topic_progress}


@app.post("/api/generate/topic-quiz")
async def generate_topic_quiz(request: Request, payload: GenerateRequest) -> Dict[str, Any]:
    uid = await resolve_uid(request, payload.uid)
    topic_title = payload.topicTitle or f"Topic {payload.topicIndex or 1}"
    chapter = find_chapter_context(payload.lessonChapters, topic_title, payload.subject)
    user_prompt = (
        f"Subject: {payload.subject}\n"
        f"Topic title: {chapter['title']}\n"
        f"Chapter focus: {chapter['focus']}\n"
        f"Chapter takeaway: {chapter['takeaway']}\n"
        f"Reason: {payload.reason}\n"
        f"Context note: {payload.note or ''}\n"
        "Generate exactly 6 multiple-choice questions for this chapter.\n"
        "Each question must be unique; do not repeat the same answer option text across questions.\n"
        "Return JSON only."
    )
    source = "ai"
    ai_questions = await fetch_ai_mcq_batch(
        SYSTEM_PROMPTS["topic_quiz"],
        user_prompt,
        6,
        chapter["title"],
    )
    if len(ai_questions) < 4:
        ai_questions = await fetch_ai_mcq_batch(
            SYSTEM_PROMPTS["topic_quiz"],
            user_prompt + "\nUse harder, more specific scenarios. Return JSON only.",
            6,
            chapter["title"],
            temperature=0.7,
        )
    if len(ai_questions) < 4:
        source = "fallback"
        ai_questions = build_grand_chapter_questions(chapter, payload.subject, 6)

    session = upsert_session(uid, payload.sessionId, {"status": "topic-quiz-ready"})
    return {
        "ok": True,
        "session": session,
        "topicTitle": topic_title,
        "questions": ai_questions[:6],
        "questionSource": source,
    }


@app.post("/api/generate/prep-reply")
async def generate_prep_reply(request: Request, payload: GenerateRequest) -> Dict[str, Any]:
    uid = await resolve_uid(request, payload.uid)
    current_topic = payload.topicTitle or "Current chapter"
    chapter_titles = []
    for item in payload.lessonChapters or []:
        if isinstance(item, dict):
            chapter_titles.append(str(item.get("title") or item.get("focus") or ""))
        else:
            chapter_titles.append(str(item))
    system_prompt = (
        SYSTEM_PROMPTS["prep"]
        + " Follow the lesson chapter order strictly."
        + f" Current chapter to explain: {current_topic}."
        + (f" Full chapter sequence: {', '.join([chapter for chapter in chapter_titles if chapter])}." if chapter_titles else "")
    )
    messages = [
        {
            "role": "user",
            "content": (
                f"Subject: {payload.subject}\n"
                f"Reason: {payload.reason}\n"
                f"Context note: {payload.note or ''}\n"
                f"Current chapter: {current_topic}"
            ),
        },
    ]
    if payload.chatHistory:
        for message in payload.chatHistory[-8:]:
            role = message.get("role", "user")
            content = message.get("text", "")
            messages.append({"role": role if role in {"user", "assistant"} else "user", "content": content})
    if payload.message:
        messages.append({"role": "user", "content": payload.message})
    try:
        content = await groq_chat(system_prompt, messages)
    except Exception:
        content = f"Let us focus on {current_topic}. Start with the core idea, then try one example, then explain it back in your own words."
    session = upsert_session(uid, payload.sessionId, {"status": "prep-active", "prep_json": json_text({"lastReply": content})})
    return {"ok": True, "session": session, "reply": content}


@app.post("/api/generate/grand-quiz")
async def generate_grand_quiz(request: Request, payload: GenerateRequest) -> Dict[str, Any]:
    uid = await resolve_uid(request, payload.uid)
    lesson_chapters = payload.lessonChapters or []
    source = "ai"
    try:
        generated, source = await generate_grand_questions_ai(
            payload.subject,
            payload.reason,
            payload.note or "",
            lesson_chapters,
        )
        questions = {"questions": generated}
    except Exception:
        questions = build_grand_fallback(payload.subject, lesson_chapters)
        source = "fallback"
    session = upsert_session(uid, payload.sessionId, {"status": "grand-ready", "grand_test_json": json_text(questions)})
    decoded_session = decode_session(session) if session else {}
    question_list = questions.get("questions") if isinstance(questions, dict) else questions
    if not isinstance(question_list, list):
        question_list = []
    return {"ok": True, "session": decoded_session, "questions": question_list, "questionSource": source}


@app.post("/api/sessions/{session_id}/topic-progress")
async def update_topic_progress(request: Request, session_id: str, payload: TopicProgressRequest) -> Dict[str, Any]:
    uid = await resolve_uid(request, payload.uid)
    session = load_session(uid, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    topic_progress = safe_json(session.get("topic_progress_json"), []) or []
    updated = False
    for topic in topic_progress:
        if topic.get("title") == payload.topicTitle:
            topic["completed"] = payload.completed
            topic["score"] = payload.score if payload.score is not None else topic.get("score", 0)
            topic["maxScore"] = payload.maxScore if payload.maxScore is not None else topic.get("maxScore", 0)
            topic["answered"] = payload.answered if payload.answered is not None else topic.get("answered", 0)
            topic["total"] = payload.total if payload.total is not None else topic.get("total", 0)
            topic["summary"] = payload.summary or topic.get("summary", "")
            topic["strengths"] = payload.strengths or topic.get("strengths", [])
            topic["weaknesses"] = payload.weaknesses or topic.get("weaknesses", [])
            topic["durationMs"] = payload.durationMs if payload.durationMs is not None else topic.get("durationMs", 0)
            topic["updatedAt"] = utc_now()
            updated = True
            break
    if not updated:
        topic_progress.append(
            {
                "title": payload.topicTitle,
                "completed": payload.completed,
                "score": payload.score or 0,
                "maxScore": payload.maxScore or 0,
                "answered": payload.answered or 0,
                "total": payload.total or 0,
                "summary": payload.summary or "",
                "strengths": payload.strengths or [],
                "weaknesses": payload.weaknesses or [],
                "durationMs": payload.durationMs or 0,
                "updatedAt": utc_now(),
            }
        )

    session = upsert_session(
        uid,
        session_id,
        {
            "topic_progress_json": json_text(topic_progress),
            "status": "topic-complete" if payload.completed else "topic-active",
        },
    )
    decoded = decode_session(session) if session else {}
    return {"ok": True, "session": decoded, "topicProgress": topic_progress}


@app.post("/api/sessions/{session_id}/record-attempt")
async def record_attempt(request: Request, session_id: str, payload: AttemptRecordRequest) -> Dict[str, Any]:
    uid = await resolve_uid(request, payload.uid)
    record = {
        "type": payload.type,
        "name": payload.name,
        "score": payload.score,
        "maxScore": payload.maxScore,
        "answered": payload.answered,
        "total": payload.total,
        "summary": payload.summary,
        "strengths": payload.strengths,
        "weaknesses": payload.weaknesses,
        "metadata": payload.metadata,
    }
    evaluations = append_evaluation(uid, session_id, record)
    session = load_session(uid, session_id)
    decoded = decode_session(session) if session else {}
    decoded["evaluations"] = evaluations
    return {"ok": True, "session": decoded, "evaluations": evaluations}


@app.post("/api/sessions/{session_id}/complete")
async def complete_session(request: Request, session_id: str, payload: CompletionRequest) -> Dict[str, Any]:
    uid = await resolve_uid(request, payload.uid)
    session = load_session(uid, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    final_json = {
        "finalScore": payload.finalScore,
        "grandScore": payload.grandScore,
        "grandMaxScore": payload.grandMaxScore,
        "grandAnswered": payload.grandAnswered,
        "grandTotal": payload.grandTotal,
        "recommendations": payload.recommendations,
        "evaluation": payload.evaluation,
        "completedAt": utc_now(),
    }
    session = upsert_session(uid, session_id, {"status": "completed", "final_json": json_text(final_json)})
    decoded_session = decode_session(session) if session else {}
    if payload.evaluation:
        append_evaluation(
            uid,
            session_id,
            {
                "type": "session_complete",
                "name": f"{decoded_session.get('subject') or 'Study path'} — Final evaluation",
                "score": payload.grandScore or 0,
                "maxScore": payload.grandMaxScore or 0,
                "answered": payload.grandAnswered or 0,
                "total": payload.grandTotal or 0,
                "summary": payload.evaluation.get("overallSummary", ""),
                "strengths": payload.evaluation.get("strongAreas", []),
                "weaknesses": payload.evaluation.get("weakAreas", []),
                "metadata": {"evaluation": payload.evaluation, "recommendations": payload.recommendations},
            },
        )
    decoded = decode_session(load_session(uid, session_id) or session)
    return {"ok": True, "session": decoded, "final": final_json}


@app.get("/api/users/{uid}/sessions")
async def list_sessions(request: Request, uid: str) -> Dict[str, Any]:
    await resolve_uid(request, uid)
    with get_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM sessions WHERE uid = ? ORDER BY updated_at DESC", (uid,))
        rows = [decode_session(row) for row in cursor.fetchall()]

    history = []
    for session in rows:
        lesson_plan = session.get("lessonPlan") or {}
        chapters = lesson_plan.get("chapters") if isinstance(lesson_plan, dict) else []
        topic_progress = session.get("topicProgress") or []
        completed_topics = [item for item in topic_progress if item.get("completed")]
        incomplete_topics = [item for item in topic_progress if not item.get("completed")]
        evaluations = coerce_evaluations_list(session.get("evaluations"))
        history.append(
            {
                **session,
                "completedTopics": completed_topics,
                "incompleteTopics": incomplete_topics,
                "chapterCount": len(chapters) if isinstance(chapters, list) else 0,
                "evaluations": evaluations,
                "evaluationCount": len(evaluations),
            }
        )

    return {"ok": True, "uid": uid, "history": history}


@app.get("/api/users/{uid}/history")
async def list_history(request: Request, uid: str) -> Dict[str, Any]:
    return await list_sessions(request, uid)
