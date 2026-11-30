from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .director import create_plan
from .schemas import AssetCreate, JobResponse, PlanResponse, ProjectCreate, ProjectResponse
from .store import store


settings = get_settings()
app = FastAPI(title="Shop Director API", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=settings.origins, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "director_provider": settings.director_provider,
            "video_provider": settings.video_provider}


@app.post("/api/projects", response_model=ProjectResponse, status_code=201)
def create_project(payload: ProjectCreate) -> ProjectResponse:
    project = store.create_project(payload.brief, payload.asset_count)
    plan = create_plan(payload.brief, payload.asset_count, settings.director_provider)
    return store.save_plan(project.id, plan)


@app.get("/api/projects/{project_id}", response_model=ProjectResponse)
def get_project(project_id: str) -> ProjectResponse:
    project = store.projects.get(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


@app.post("/api/projects/{project_id}/plan", response_model=PlanResponse)
def plan_project(project_id: str) -> PlanResponse:
    project = store.projects.get(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    plan = create_plan(project.brief, project.asset_count, settings.director_provider)
    store.save_plan(project_id, plan)
    return plan


@app.post("/api/projects/{project_id}/assets", status_code=201)
def register_asset(project_id: str, asset: AssetCreate) -> dict[str, str | int]:
    if project_id not in store.projects:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"id": f"asset_{project_id}_{asset.filename}", "filename": asset.filename, "size_bytes": asset.size_bytes}


@app.post("/api/projects/{project_id}/generate", response_model=JobResponse, status_code=202)
def generate_project(project_id: str) -> JobResponse:
    project = store.projects.get(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if not project.plan:
        raise HTTPException(status_code=409, detail="Project has no plan")
    return store.create_job(project_id, [shot.id for shot in project.plan.shots])


@app.get("/api/jobs/{job_id}", response_model=JobResponse)
def get_job(job_id: str) -> JobResponse:
    if job_id not in store.jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    return store.get_job(job_id)

