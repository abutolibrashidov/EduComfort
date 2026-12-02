from pydantic_settings import BaseSettings
from pydantic import ConfigDict
from typing import Optional


class Settings(BaseSettings):
    # Database
    DATABASE_URL: str

    # Auth
    SECRET_KEY: str
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    # When true, /auth/register needs a phone_verification_token from /auth/phone/verify
    REQUIRE_PHONE_VERIFICATION: bool = False
    ALGORITHM: str = "HS256"

    # AI
    OPENAI_API_KEY: Optional[str] = None
    OPENAI_MODEL: str = "gpt-3.5-turbo"
    # Google Gemini powers the teacher question generator and the student tutor (/ai)
    GEMINI_API_KEY: Optional[str] = None
    GEMINI_MODEL: str = "gemini-flash-latest"

    # CORS
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # AWS S3 and Local Storage
    AWS_ACCESS_KEY_ID: Optional[str] = None
    AWS_SECRET_ACCESS_KEY: Optional[str] = None
    AWS_S3_BUCKET_NAME: Optional[str] = None
    AWS_S3_REGION: str = "us-east-1"
    MEDIA_ROOT: str = "uploads"

    # Environment
    ENVIRONMENT: str = "development"

    # Redis (optional — features degrade gracefully when not set)
    # DB 0 = app caching (leaderboards, XP caps, rate limits)
    # DB 1 = Celery broker (set CELERY_BROKER_URL separately if needed)
    REDIS_URL: Optional[str] = None  # e.g. redis://localhost:6379/0

    # Read Replica (optional — falls back to DATABASE_URL when not set)
    DATABASE_READ_URL: Optional[str] = None


    # Sentry
    SENTRY_DSN: Optional[str] = None

    # ✅ SMTP Email (Gmail App Password)
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: Optional[str] = None
    SMTP_PASSWORD: Optional[str] = None
    EMAIL_FROM: str = "EduComfort <noreply@educomfort.uz>"

    # Frontend URL (used in password reset links)
    FRONTEND_URL: str = "https://educomfort.uz"

    # SMS — Eskiz (O'zbekiston)
    ESKIZ_EMAIL: Optional[str] = None
    ESKIZ_PASSWORD: Optional[str] = None

    # Click Integration
    CLICK_MERCHANT_ID: Optional[str] = None
    CLICK_SERVICE_ID: Optional[str] = None
    CLICK_SECRET_KEY: Optional[str] = None

    # Uzum Integration
    UZUM_TERMINAL_ID: Optional[str] = None
    UZUM_SECRET_KEY: Optional[str] = None

    # Telegram
    TELEGRAM_BOT_TOKEN: Optional[str] = None
    # Passed to setWebhook(secret_token=...); webhook calls without it are rejected
    TELEGRAM_WEBHOOK_SECRET: Optional[str] = None
    # Used for the "Sign in with Telegram" deep link; looked up via getMe when empty
    TELEGRAM_BOT_USERNAME: Optional[str] = None

    # Google sign-in (OAuth 2.0 Web client ID from Google Cloud Console)
    GOOGLE_CLIENT_ID: Optional[str] = None

    # Initial platform owner account (created on startup only if both are set)
    SUPER_ADMIN_EMAIL: Optional[str] = None
    SUPER_ADMIN_PHONE: Optional[str] = None
    SUPER_ADMIN_PASSWORD: Optional[str] = None

    model_config = ConfigDict(
        env_file=".env",
        extra="ignore"
    )


settings = Settings()