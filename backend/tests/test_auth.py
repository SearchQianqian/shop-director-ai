import pytest
from fastapi import HTTPException

from app import auth
from app.config import Settings


def secured_settings() -> Settings:
    return Settings(auth_required=True, auth_email="owner@example.com", auth_password="correct-horse",
                    auth_token_secret="test-secret", auth_token_ttl_hours=1)


def test_credentials_and_signed_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth, "get_settings", secured_settings)
    assert auth.validate_credentials("OWNER@example.com", "correct-horse")
    token, expires_in = auth.issue_token("owner@example.com")
    assert expires_in == 3600
    assert auth.require_auth(f"Bearer {token}") == "owner@example.com"


def test_rejects_modified_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth, "get_settings", secured_settings)
    token, _ = auth.issue_token("owner@example.com")
    with pytest.raises(HTTPException) as error:
        auth.require_auth(f"Bearer {token}x")
    assert error.value.status_code == 401


def test_public_demo_credentials(monkeypatch: pytest.MonkeyPatch) -> None:
    def demo_settings() -> Settings:
        return Settings(auth_required=True, auth_email="test1.bytedance", auth_password="12345678",
                        auth_token_secret="generated-by-render")

    monkeypatch.setattr(auth, "get_settings", demo_settings)
    assert auth.validate_credentials("test1.bytedance", "12345678")
    assert not auth.validate_credentials("test1.bytedance", "wrong-password")


def test_public_reviewer_works_with_existing_render_account(monkeypatch: pytest.MonkeyPatch) -> None:
    def existing_render_settings() -> Settings:
        return Settings(auth_required=True, auth_email="existing@example.com", auth_password="existing-password",
                        auth_token_secret="render-secret")

    monkeypatch.setattr(auth, "get_settings", existing_render_settings)
    assert auth.validate_credentials("test1.bytedance", "12345678")
    assert auth.validate_credentials("existing@example.com", "existing-password")

