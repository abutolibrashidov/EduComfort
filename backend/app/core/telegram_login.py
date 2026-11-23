"""Sign in through the Telegram bot.

Flow:
  1. The site calls POST /auth/telegram/start and gets a one-time nonce, a short
     confirmation code and a t.me deep link (``?start=login_<nonce>``).
  2. The bot receives ``/start login_<nonce>``, shows the code and asks the user to
     share their own contact.
  3. The shared phone is matched to an account; the nonce is marked with the user id.
  4. The site polls GET /auth/telegram/status/<nonce> and receives the access token once.

State lives in Redis for LOGIN_TTL seconds, so Telegram sign-in needs Redis.
"""
import secrets
from typing import Optional

import httpx
from loguru import logger

from app.core.config import settings
from app.core.redis_client import get_redis_client

LOGIN_TTL = 300
START_PREFIX = "login_"

_bot_username: Optional[str] = None


def _key(nonce: str) -> str:
    return f"tg_login:{nonce}"


def _chat_key(chat_id) -> str:
    return f"tg_login_chat:{chat_id}"


def bot_username() -> Optional[str]:
    """Bot username from settings, otherwise looked up once via getMe."""
    global _bot_username
    if settings.TELEGRAM_BOT_USERNAME:
        return settings.TELEGRAM_BOT_USERNAME.lstrip("@")
    if _bot_username or not settings.TELEGRAM_BOT_TOKEN:
        return _bot_username
    try:
        res = httpx.get(f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}/getMe", timeout=10)
        _bot_username = res.json().get("result", {}).get("username")
    except Exception as e:
        logger.error(f"Telegram getMe failed: {e}")
    return _bot_username


def telegram_login_enabled() -> bool:
    return bool(settings.TELEGRAM_BOT_TOKEN) and get_redis_client() is not None


def start_login() -> Optional[dict]:
    redis = get_redis_client()
    username = bot_username()
    if not redis or not username:
        return None
    nonce = secrets.token_urlsafe(24)
    code = f"{secrets.randbelow(10000):04d}"
    redis.setex(_key(nonce), LOGIN_TTL, f"pending:{code}")
    return {
        "nonce": nonce,
        "code": code,
        "url": f"https://t.me/{username}?start={START_PREFIX}{nonce}",
        "expires_in": LOGIN_TTL,
    }


def read_status(nonce: str) -> Optional[str]:
    """Raw state: 'pending:<code>', 'user:<id>', 'not_registered', or None when expired."""
    redis = get_redis_client()
    if not redis:
        return None
    val = redis.get(_key(nonce))
    if isinstance(val, bytes):
        val = val.decode()
    return val


def consume(nonce: str) -> None:
    redis = get_redis_client()
    if redis:
        redis.delete(_key(nonce))


# ---- bot side ----

def bind_chat(chat_id, nonce: str) -> Optional[str]:
    """Remember which login this chat is confirming. Returns the confirmation code."""
    state = read_status(nonce)
    if not state or not state.startswith("pending:"):
        return None
    get_redis_client().setex(_chat_key(chat_id), LOGIN_TTL, nonce)
    return state.split(":", 1)[1]


def pending_nonce_for_chat(chat_id) -> Optional[str]:
    redis = get_redis_client()
    if not redis:
        return None
    val = redis.get(_chat_key(chat_id))
    if isinstance(val, bytes):
        val = val.decode()
    return val


def complete(chat_id, nonce: str, user_id: Optional[int]) -> bool:
    """Mark the login as done for user_id (or not_registered). False if it expired meanwhile."""
    redis = get_redis_client()
    redis.delete(_chat_key(chat_id))
    state = read_status(nonce)
    if not state or not state.startswith("pending:"):
        return False
    redis.setex(_key(nonce), LOGIN_TTL, f"user:{user_id}" if user_id else "not_registered")
    return True
