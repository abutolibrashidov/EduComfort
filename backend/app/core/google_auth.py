"""Google sign-in token verification.

Accepts either a Google ID token (JWT from Google Identity Services / mobile SDKs)
or an OAuth access token (from the GIS token client used by the web login button).
Both are checked against Google's tokeninfo endpoint, and the token's audience must
be our GOOGLE_CLIENT_ID — otherwise a token issued to another app could be replayed here.
"""
from dataclasses import dataclass
from typing import Optional

import httpx
from fastapi import HTTPException, status
from loguru import logger

from app.core.config import settings

TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
VALID_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


@dataclass
class GoogleIdentity:
    sub: str
    email: str
    first_name: str
    last_name: str
    picture: Optional[str] = None


def google_enabled() -> bool:
    return bool(settings.GOOGLE_CLIENT_ID)


def _invalid(detail: str = "Invalid Google token") -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail)


def verify_google_token(token: str) -> GoogleIdentity:
    if not google_enabled():
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Google sign-in is not configured")
    if not token or not isinstance(token, str):
        raise _invalid()

    is_id_token = token.count(".") == 2
    param = "id_token" if is_id_token else "access_token"
    try:
        with httpx.Client(timeout=10) as client:
            res = client.get(TOKENINFO_URL, params={param: token})
            if res.status_code != 200:
                raise _invalid()
            info = res.json()

            if info.get("aud") != settings.GOOGLE_CLIENT_ID and info.get("azp") != settings.GOOGLE_CLIENT_ID:
                logger.warning("Google token rejected: audience mismatch")
                raise _invalid()
            if is_id_token and info.get("iss") not in VALID_ISSUERS:
                raise _invalid()
            if str(info.get("email_verified")).lower() != "true" or not info.get("email"):
                raise _invalid("Google account email is not verified")

            # Access-token tokeninfo carries no profile fields, so fetch them
            if not is_id_token:
                profile = client.get(USERINFO_URL, headers={"Authorization": f"Bearer {token}"})
                if profile.status_code == 200:
                    info = {**profile.json(), **info}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Google token verification failed: {e}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not reach Google")

    return GoogleIdentity(
        sub=str(info.get("sub", "")),
        email=info["email"].lower(),
        first_name=info.get("given_name") or info["email"].split("@")[0],
        last_name=info.get("family_name") or "",
        picture=info.get("picture"),
    )
