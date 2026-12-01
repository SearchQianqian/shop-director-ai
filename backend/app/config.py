from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: str = "development"
    allowed_origins: str = "http://localhost:5173"
    director_provider: str = "mock"
    director_model: str = "qwen/qwen3.8-27b"
    openai_api_key: str = ""
    groq_api_key: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    director_fallback_to_mock: bool = True
    video_provider: str = "mock"
    minimax_api_key: str = ""
    minimax_base_url: str = "https://api.minimax.io"
    minimax_video_model: str = "MiniMax-H3-Lite"
    minimax_video_resolution: str = "480P"
    minimax_speech_model: str = "speech-02-turbo"
    minimax_voice_id: str = "male-qn-qingse"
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

