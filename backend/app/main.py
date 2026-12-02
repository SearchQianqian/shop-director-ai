from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .config import get_settings
from .auth import issue_token, require_auth, validate_credentials
from .director import create_plan
from .schemas import (AudioTaskCreate, AudioTaskResponse, AuthLogin, AuthToken, AssetCreate,
                      JobResponse, MediaMixCreate, MediaMixResponse, PlanResponse, ProjectCreate,
                      ProjectResponse, SoundTemplateResponse, VideoTaskCreate, VideoTaskResponse)
from .minimax_audio import MiniMaxAudioClient, MiniMaxAudioError
from .minimax_video import MiniMaxVideoClient, MiniMaxVideoError
from .media_mix import MEDIA_DIR, MediaMixError, mix_media
from .sound_templates import MUSIC_TEMPLATES, ensure_sound_assets, select_music
from .store import store


settings = get_settings()
app = FastAPI(title="Shop Director API", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=settings.origins, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])
app.mount("/media", StaticFiles(directory=MEDIA_DIR), name="media")
ensure_sound_assets()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "director_provider": settings.director_provider,
            "video_provider": settings.video_provider,
            "minimax_configured": str(bool(settings.minimax_api_key)).lower()}


@app.get("/auth/status")
def auth_status() -> dict[str, bool]:
    return {"required": settings.auth_required}


@app.post("/auth/login", response_model=AuthToken)
def login(payload: AuthLogin) -> AuthToken:
    if not validate_credentials(payload.email, payload.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token, expires_in = issue_token(payload.email)
    return AuthToken(token=token, expires_in=expires_in)


@app.post("/api/projects", response_model=ProjectResponse, status_code=201)
def create_project(payload: ProjectCreate, _: str = Depends(require_auth)) -> ProjectResponse:
    project = store.create_project(payload.brief, payload.asset_count)
    api_key = settings.groq_api_key if settings.director_provider == "groq" else settings.openai_api_key
    plan = create_plan(payload.brief, payload.asset_count, settings.director_provider,
                       model=settings.director_model, api_key=api_key,
                       fallback_to_mock=settings.director_fallback_to_mock,
                       groq_base_url=settings.groq_base_url)
    return store.save_plan(project.id, plan)


@app.get("/api/projects/{project_id}", response_model=ProjectResponse)
def get_project(project_id: str, _: str = Depends(require_auth)) -> ProjectResponse:
    project = store.projects.get(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


@app.post("/api/projects/{project_id}/plan", response_model=PlanResponse)
def plan_project(project_id: str, _: str = Depends(require_auth)) -> PlanResponse:
    project = store.projects.get(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    api_key = settings.groq_api_key if settings.director_provider == "groq" else settings.openai_api_key
    plan = create_plan(project.brief, project.asset_count, settings.director_provider,
                       model=settings.director_model, api_key=api_key,
                       fallback_to_mock=settings.director_fallback_to_mock,
                       groq_base_url=settings.groq_base_url)
    store.save_plan(project_id, plan)
    return plan


@app.post("/api/projects/{project_id}/assets", status_code=201)
def register_asset(project_id: str, asset: AssetCreate, _: str = Depends(require_auth)) -> dict[str, str | int]:
    if project_id not in store.projects:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"id": f"asset_{project_id}_{asset.filename}", "filename": asset.filename, "size_bytes": asset.size_bytes}


@app.post("/api/projects/{project_id}/generate", response_model=JobResponse, status_code=202)
def generate_project(project_id: str, _: str = Depends(require_auth)) -> JobResponse:
    project = store.projects.get(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if not project.plan:
        raise HTTPException(status_code=409, detail="Project has no plan")
    return store.create_job(project_id, [shot.id for shot in project.plan.shots])


@app.get("/api/jobs/{job_id}", response_model=JobResponse)
def get_job(job_id: str, _: str = Depends(require_auth)) -> JobResponse:
    if job_id not in store.jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    return store.get_job(job_id)


def minimax_client() -> MiniMaxVideoClient:
    return MiniMaxVideoClient(
        settings.minimax_api_key,
        base_url=settings.minimax_base_url,
        model=settings.minimax_video_model,
        resolution=settings.minimax_video_resolution,
    )


@app.post("/api/videos", response_model=VideoTaskResponse, status_code=202)
def create_video_task(payload: VideoTaskCreate, _: str = Depends(require_auth)) -> VideoTaskResponse:
    try:
        return minimax_client().create_task(payload)
    except MiniMaxVideoError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/videos/{task_id}", response_model=VideoTaskResponse)
def get_video_task(task_id: str, _: str = Depends(require_auth)) -> VideoTaskResponse:
    try:
        return minimax_client().query_task(task_id)
    except MiniMaxVideoError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/audio", response_model=AudioTaskResponse, status_code=201)
def create_voiceover(payload: AudioTaskCreate, _: str = Depends(require_auth)) -> AudioTaskResponse:
    try:
        client = MiniMaxAudioClient(
            settings.minimax_api_key,
            base_url=settings.minimax_base_url,
            model=settings.minimax_speech_model,
            default_voice_id=settings.minimax_voice_id,
        )
        return client.create_voiceover(payload)
    except MiniMaxAudioError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/mixes", response_model=MediaMixResponse, status_code=201)
def create_media_mix(payload: MediaMixCreate, request: Request,
                     _: str = Depends(require_auth)) -> MediaMixResponse:
    try:
        filename = mix_media(payload)
    except MediaMixError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    base_url = str(request.base_url).rstrip("/")
    return MediaMixResponse(media_url=f"{base_url}/media/{filename}")


@app.get("/api/sound-templates", response_model=list[SoundTemplateResponse])
def get_sound_templates(request: Request, mood: str = "") -> list[SoundTemplateResponse]:
    base_url = str(request.base_url).rstrip("/")
    selected = select_music(mood).id if mood else None
    ordered = sorted(MUSIC_TEMPLATES, key=lambda item: item.id != selected)
    return [SoundTemplateResponse(id=item.id, name=item.name, description=item.description,
                                  preview_url=f"{base_url}/media/{item.filename}") for item in ordered]

