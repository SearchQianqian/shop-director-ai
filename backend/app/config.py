from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: str = "development"
    allowed_origins: str = "http://localhost:5173"
    director_provider: str = "mock"
    director_model: str = "gpt-4o-mini"
    openai_api_key: str = ""
    director_fallback_to_mock: bool = True
    video_provider: str = "mock"
    ark_api_key: str = ""
    auth_required: bool = False
    auth_email: str = ""
    auth_password: str = ""
    auth_token_secret: str = ""
    auth_token_ttl_hours: int = 12

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def origins(self) -> list[str]:
        return [item.strip() for item in self.allowed_origins.split(",") if item.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()

