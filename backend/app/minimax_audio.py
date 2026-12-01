from __future__ import annotations

import httpx

from .schemas import AudioTaskCreate, AudioTaskResponse


class MiniMaxAudioError(RuntimeError):
    pass


class MiniMaxAudioClient:
    def __init__(self, api_key: str, *, base_url: str, model: str, default_voice_id: str) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.default_voice_id = default_voice_id

    def create_voiceover(self, payload: AudioTaskCreate) -> AudioTaskResponse:
        if not self.api_key:
            raise MiniMaxAudioError("MINIMAX_API_KEY is not configured")
        body = {
            "model": self.model,
            "text": payload.text,
            "stream": False,
            "voice_setting": {
                "voice_id": payload.voice_id or self.default_voice_id,
                "speed": payload.speed,
                "vol": 1,
                "pitch": 0,
            },
            "audio_setting": {
                "sample_rate": 32000,
                "bitrate": 128000,
                "format": "mp3",
                "channel": 1,
            },
            "subtitle_enable": True,
            "output_format": "url",
        }
        try:
            response = httpx.post(
                f"{self.base_url}/v1/t2a_v2",
                headers={"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"},
                json=body,
                timeout=90,
            )
            response.raise_for_status()
            result = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            detail = getattr(getattr(exc, "response", None), "text", "")
            raise MiniMaxAudioError(f"MiniMax TTS request failed: {detail or exc}") from exc

        base_resp = result.get("base_resp") or {}
        if base_resp.get("status_code", 0) != 0:
            raise MiniMaxAudioError(base_resp.get("status_msg") or "MiniMax TTS returned an error")
        data = result.get("data") or {}
        audio_url = data.get("audio")
        if not isinstance(audio_url, str) or not audio_url.startswith(("https://", "http://")):
            raise MiniMaxAudioError("MiniMax TTS did not return a playable audio URL")
        extra = result.get("extra_info") or {}
        return AudioTaskResponse(
            audio_url=audio_url,
            subtitle_url=data.get("subtitle_file"),
            duration_ms=int(extra.get("audio_length") or 0),
            model=self.model,
            estimated_cost_usd=round(len(payload.text) * 0.00006, 6),
        )
