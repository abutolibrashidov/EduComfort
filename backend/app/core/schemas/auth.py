from typing import Optional
from pydantic import BaseModel

class LoginRequest(BaseModel):
    login: str
    password: str

class CodeLoginRequest(BaseModel):
    code: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"

class GoogleAuthRequest(BaseModel):
    token: str  # Google ID token or OAuth access token

class GoogleConfigResponse(BaseModel):
    enabled: bool
    client_id: Optional[str] = None

class ForgotPasswordRequest(BaseModel):
    login: str

class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


class RefreshRequest(BaseModel):
    refresh: str


class PhoneSendCodeRequest(BaseModel):
    phone_number: str


class PhoneVerifyRequest(BaseModel):
    phone_number: str
    code: str
