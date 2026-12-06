import base64
import hashlib
import hmac
import json
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Header, HTTPException

from .config import get_settings


PUBLIC_REVIEWER_EMAIL = "test1.bytedance"
PUBLIC_REVIEWER_PASSWORD = "12345678"


def _encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _decode(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


def issue_token(email: str) -> tuple[str, int]:
    settings = get_settings()
    ttl_seconds = settings.auth_token_ttl_hours * 3600
    payload = {
        "sub": email,
        "exp": int((datetime.now(timezone.utc) + timedelta(seconds=ttl_seconds)).timestamp()),
        "nonce": secrets.token_hex(8),
    }
    encoded = _encode(json.dumps(payload, separators=(",", ":")).encode())
    signature = hmac.new(settings.auth_token_secret.encode(), encoded.encode(), hashlib.sha256).digest()
    return f"{encoded}.{_encode(signature)}", ttl_seconds


def validate_credentials(email: str, password: str) -> bool:
    settings = get_settings()
    normalized_email = email.strip().lower()
    public_reviewer = (
        secrets.compare_digest(normalized_email, PUBLIC_REVIEWER_EMAIL)
        and secrets.compare_digest(password, PUBLIC_REVIEWER_PASSWORD)
    )
    configured_account = bool(
        settings.auth_required
        and settings.auth_email
        and settings.auth_password
        and secrets.compare_digest(normalized_email, settings.auth_email.strip().lower())
        and secrets.compare_digest(password, settings.auth_password)
    )
    return public_reviewer or configured_account


def require_auth(authorization: str | None = Header(default=None)) -> str:
    settings = get_settings()
    if not settings.auth_required:
        return "demo"
    if not settings.auth_token_secret:
        raise HTTPException(status_code=503, detail="Authentication is not configured")
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    try:
        encoded, supplied_signature = authorization[7:].split(".", 1)
        expected = hmac.new(settings.auth_token_secret.encode(), encoded.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(_encode(expected), supplied_signature):
            raise ValueError("invalid signature")
        payload = json.loads(_decode(encoded))
        if int(payload["exp"]) <= int(datetime.now(timezone.utc).timestamp()):
            raise ValueError("expired token")
        return str(payload["sub"])
    except (KeyError, ValueError, TypeError, json.JSONDecodeError):
        raise HTTPException(status_code=401, detail="Invalid or expired token") from None
