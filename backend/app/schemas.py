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


class PlanResponse(BaseModel):
    strategy_id: Literal["emotion", "proof", "conversion"]
    strategy_name: str
    rationale: str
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

