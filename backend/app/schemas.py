from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class BriefInput(BaseModel):
    brand: str = ""
    product: str = ""
    goal: str = ""
    audience: str = ""
    selling_point: str = ""
    price: str = ""
    cta: str = ""
    style: str = ""


class ProjectCreate(BaseModel):
    brief: BriefInput
    asset_count: int = Field(default=0, ge=0, le=10)


class AuthLogin(BaseModel):
    email: str
    password: str


class AuthToken(BaseModel):
    token: str
    expires_in: int


class AssetCreate(BaseModel):
    filename: str
    content_type: str = "image/jpeg"
    size_bytes: int = Field(default=0, ge=0)


class ShotPlan(BaseModel):
    id: str = ""
    order: int = 0
    title: str
    duration: int
    scene: str
    camera: str
    overlay: str = ""
    purpose: str
    evidence: str
    source: str
    generation_method: Literal["文生视频", "图生视频", "真实素材运镜", "确定性合成"]
    risk_level: Literal["低", "中", "高"]
    risk_note: str
    status: Literal["ready", "queued", "generating", "review", "retry"] = "ready"
    progress: int = 0
    retry_count: int = 0


class AudioPlan(BaseModel):
    voiceover: str = ""
    voice_style: str = "自然、温暖、可信"
    bgm_mood: str = "轻快、克制、不抢旁白"
    sound_effects: list[str] = Field(default_factory=list)


class PlanResponse(BaseModel):
    strategy_id: Literal["emotion", "proof", "conversion"]
    strategy_name: str
    rationale: str
    audio_plan: AudioPlan = Field(default_factory=AudioPlan)
    shots: list[ShotPlan]
    estimated_cost: float = 0
    planner_provider: str = ""


class ProjectResponse(BaseModel):
    id: str
    status: Literal["draft", "planned", "generating", "completed", "failed"]
    brief: BriefInput
    asset_count: int
    plan: PlanResponse | None = None
    created_at: datetime


class JobShotStatus(BaseModel):
    id: str
    status: Literal["queued", "generating", "review"]
    progress: int


class JobResponse(BaseModel):
    id: str
    project_id: str
    status: Literal["queued", "running", "completed", "failed"]
    progress: int
    shots: list[JobShotStatus]
    provider: str


class VideoTaskCreate(BaseModel):
    prompt: str = Field(min_length=1, max_length=7000)
    duration: int = Field(default=4, ge=4, le=15)
    ratio: Literal["9:16", "16:9", "1:1", "4:3", "3:4", "21:9"] = "9:16"
    generate_audio: bool = False


class VideoTaskResponse(BaseModel):
    task_id: str
    status: Literal["submitted", "queued", "processing", "succeeded", "failed", "cancelled"]
    video_url: str | None = None
    error: str | None = None
    model: str = "MiniMax-H3-Lite"
    resolution: str = "480P"
    estimated_cost_usd: float = 0.0


class AudioTaskCreate(BaseModel):
    text: str = Field(min_length=1, max_length=10000)
    voice_id: str = "male-qn-qingse"
    speed: float = Field(default=1.0, ge=0.5, le=2.0)


class AudioTaskResponse(BaseModel):
    audio_url: str
    subtitle_url: str | None = None
    duration_ms: int = 0
    model: str = "speech-02-turbo"
    estimated_cost_usd: float = 0.0


class MediaSegment(BaseModel):
    order: int = Field(ge=1, le=99)
    start_seconds: float = Field(ge=0.0, le=120.0)
    duration_seconds: float = Field(gt=0.0, le=120.0)
    narration: str = Field(default="", max_length=1000)
    overlay: str = Field(default="", max_length=160)
    voice_url: str | None = None


class MediaMixCreate(BaseModel):
    video_url: str
    voice_url: str | None = None
    music_url: str | None = None
    music_volume: float = Field(default=0.18, ge=0.0, le=1.0)
    duration_seconds: float = Field(default=19.0, ge=2.0, le=120.0)
    source_duration_seconds: float = Field(default=15.0, ge=2.0, le=120.0)
    voiceover_text: str = Field(default="", max_length=10000)
    brand: str = Field(default="", max_length=80)
    product: str = Field(default="", max_length=120)
    price: str = Field(default="", max_length=120)
    cta: str = Field(default="", max_length=160)
    segments: list[MediaSegment] = Field(default_factory=list, max_length=20)


class MediaMixResponse(BaseModel):
    media_url: str
    status: Literal["succeeded"] = "succeeded"


class SoundTemplateResponse(BaseModel):
    id: str
    name: str
    description: str
    preview_url: str

