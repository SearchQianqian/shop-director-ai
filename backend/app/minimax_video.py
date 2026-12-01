from typing import Any

import httpx

from .schemas import VideoTaskCreate, VideoTaskResponse


class MiniMaxVideoError(RuntimeError):
    pass


class MiniMaxVideoClient:
    def __init__(self, api_key: str, *, base_url: str = "https://api.minimax.io",
                 model: str = "MiniMax-H3-Lite", resolution: str = "480P",
                 transport: httpx.BaseTransport | None = None) -> None:
        if not api_key:
            raise MiniMaxVideoError("MINIMAX_API_KEY is not configured")
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.resolution = resolution
        self.transport = transport

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}

    def create_task(self, request: VideoTaskCreate) -> VideoTaskResponse:
        payload = {
            "model": self.model,
            "content": [{"type": "text", "text": request.prompt}],
            "duration": request.duration,
            "resolution": self.resolution,
            "ratio": request.ratio,
            "generate_audio": request.generate_audio,
        }
        data = self._request("POST", "/v2/video_generation", json=payload)
        task_id = data.get("task_id")
        if not task_id:
            raise MiniMaxVideoError(f"MiniMax did not return task_id: {data}")
        return VideoTaskResponse(
            task_id=str(task_id), status="submitted", model=self.model,
            resolution=self.resolution,
            estimated_cost_usd=round(request.duration * 0.025, 4),
        )

    def query_task(self, task_id: str) -> VideoTaskResponse:
        data = self._request("GET", f"/v2/query/video_generation/{task_id}")
        task = data.get("task") or {}
        raw_status = str(task.get("status", "processing"))
        status_map = {"created": "queued", "pending": "queued", "running": "processing"}
        status = status_map.get(raw_status, raw_status)
        if status not in {"queued", "processing", "succeeded", "failed", "cancelled"}:
            status = "processing"
        content = task.get("content") or {}
        error = task.get("error")
        if isinstance(error, dict):
            error = error.get("message") or str(error)
        duration = int(task.get("duration") or 0)
        return VideoTaskResponse(
            task_id=str(task.get("id") or task_id), status=status,
            video_url=content.get("url"), error=str(error) if error else None,
            model=str(task.get("model") or self.model),
            resolution=str(task.get("resolution") or self.resolution),
            estimated_cost_usd=round(duration * 0.025, 4) if duration else 0.0,
        )

    def _request(self, method: str, path: str, **kwargs: Any) -> dict[str, Any]:
        try:
            with httpx.Client(base_url=self.base_url, headers=self.headers,
                              timeout=30.0, transport=self.transport) as client:
                response = client.request(method, path, **kwargs)
                response.raise_for_status()
                return response.json()
        except httpx.HTTPStatusError as exc:
            detail = exc.response.text[:500]
            raise MiniMaxVideoError(f"MiniMax API {exc.response.status_code}: {detail}") from exc
        except (httpx.HTTPError, ValueError) as exc:
            raise MiniMaxVideoError(f"MiniMax API request failed: {exc}") from exc
