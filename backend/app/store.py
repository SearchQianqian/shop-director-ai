from dataclasses import dataclass
from datetime import datetime, timezone
from time import monotonic
from uuid import uuid4

from .schemas import BriefInput, JobResponse, JobShotStatus, PlanResponse, ProjectResponse


@dataclass
class JobRecord:
    id: str
    project_id: str
    shot_ids: list[str]
    started_at: float


class MemoryStore:
    def __init__(self) -> None:
        self.projects: dict[str, ProjectResponse] = {}
        self.jobs: dict[str, JobRecord] = {}

    def create_project(self, brief: BriefInput, asset_count: int) -> ProjectResponse:
        project = ProjectResponse(id=f"prj_{uuid4().hex[:12]}", status="draft", brief=brief,
                                  asset_count=asset_count, created_at=datetime.now(timezone.utc))
        self.projects[project.id] = project
        return project

    def save_plan(self, project_id: str, plan: PlanResponse) -> ProjectResponse:
        project = self.projects[project_id].model_copy(update={"plan": plan, "status": "planned"})
        self.projects[project_id] = project
        return project

    def create_job(self, project_id: str, shot_ids: list[str]) -> JobResponse:
        job_id = f"job_{uuid4().hex[:12]}"
        self.jobs[job_id] = JobRecord(job_id, project_id, shot_ids, monotonic())
        self.projects[project_id] = self.projects[project_id].model_copy(update={"status": "generating"})
        return self.get_job(job_id)

    def get_job(self, job_id: str) -> JobResponse:
        job = self.jobs[job_id]
        elapsed = monotonic() - job.started_at
        shot_states: list[JobShotStatus] = []
        for index, shot_id in enumerate(job.shot_ids):
            local_time = elapsed - index * 0.65
            if local_time < 0.5:
                status, progress = "queued", 8
            elif local_time < 2.2:
                status, progress = "generating", min(92, 30 + int((local_time - 0.5) * 36))
            else:
                status, progress = "review", 100
            shot_states.append(JobShotStatus(id=shot_id, status=status, progress=progress))
        total = round(sum(item.progress for item in shot_states) / max(len(shot_states), 1))
        done = all(item.status == "review" for item in shot_states)
        if done:
            self.projects[job.project_id] = self.projects[job.project_id].model_copy(update={"status": "completed"})
        return JobResponse(id=job.id, project_id=job.project_id, status="completed" if done else "running",
                           progress=total, shots=shot_states, provider="mock")


store = MemoryStore()

