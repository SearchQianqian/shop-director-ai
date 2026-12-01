import json

import httpx

from app.minimax_video import MiniMaxVideoClient
from app.schemas import VideoTaskCreate


def test_create_h3_lite_480p_task() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content)
        assert request.headers["Authorization"] == "Bearer test-key"
        assert payload["model"] == "MiniMax-H3-Lite"
        assert payload["resolution"] == "480P"
        assert payload["duration"] == 4
        assert payload["ratio"] == "9:16"
        return httpx.Response(200, json={"task_id": "task-123"})

    client = MiniMaxVideoClient("test-key", transport=httpx.MockTransport(handler))
    result = client.create_task(VideoTaskCreate(prompt="一杯桂花拿铁在秋日晨光中冒着热气"))
    assert result.task_id == "task-123"
    assert result.status == "submitted"
    assert result.estimated_cost_usd == 0.1


def test_query_h3_lite_task() -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"task": {
            "id": "task-123", "model": "MiniMax-H3-Lite", "status": "succeeded",
            "resolution": "480P", "duration": 4,
            "content": {"url": "https://example.com/video.mp4"},
        }})

    client = MiniMaxVideoClient("test-key", transport=httpx.MockTransport(handler))
    result = client.query_task("task-123")
    assert result.status == "succeeded"
    assert result.video_url == "https://example.com/video.mp4"
    assert result.estimated_cost_usd == 0.1
