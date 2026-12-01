import type { Brief, GenerationMethod, RiskLevel, Shot, ShotStatus } from './types'

const configuredBase = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '')
export const backendEnabled = Boolean(configuredBase || import.meta.env.DEV)
const apiBase = configuredBase || ''

type ApiShot = {
  id: string; order: number; title: string; duration: number; scene: string; camera: string; overlay: string
  purpose: string; evidence: string; source: string; generation_method: GenerationMethod
  risk_level: RiskLevel; risk_note: string; status: ShotStatus; progress: number; retry_count: number
}

type ProjectResponse = {
  id: string
  plan: { strategy_id: string; strategy_name: string; rationale: string; shots: ApiShot[]; estimated_cost: number; planner_provider: string } | null
}

export type JobResponse = {
  id: string
  project_id: string
  status: 'queued' | 'running' | 'completed' | 'failed'
  progress: number
  shots: { id: string; status: 'queued' | 'generating' | 'review'; progress: number }[]
  provider: string
}

export type VideoTaskResponse = {
  task_id: string
  status: 'submitted' | 'queued' | 'processing' | 'succeeded' | 'failed' | 'cancelled'
  video_url: string | null
  error: string | null
  model: string
  resolution: string
  estimated_cost_usd: number
}

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const token = sessionStorage.getItem('shop-director-session')
  const headers = new Headers(init?.headers)
  headers.set('Content-Type', 'application/json')
  if (token && token !== 'local-demo') headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers,
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: string; message?: string } | null
    throw new Error(body?.detail || body?.message || `API ${response.status}`)
  }
  return response.json() as Promise<T>
}

const mapShot = (shot: ApiShot): Shot => ({
  id: shot.id, order: shot.order, title: shot.title, duration: shot.duration,
  scene: shot.scene, camera: shot.camera, overlay: shot.overlay, purpose: shot.purpose,
  evidence: shot.evidence, source: shot.source, generationMethod: shot.generation_method,
  riskLevel: shot.risk_level, riskNote: shot.risk_note, status: shot.status,
  progress: shot.progress, retryCount: shot.retry_count,
})

export const createAgentRun = async (brief: Brief, assetCount: number) => {
  const project = await request<ProjectResponse>('/api/projects', {
    method: 'POST',
    body: JSON.stringify({
      brief: {
        brand: brief.brand, product: brief.product, goal: brief.goal, audience: brief.audience,
        selling_point: brief.sellingPoint, price: brief.price, cta: brief.cta, style: brief.style,
      },
      asset_count: assetCount,
    }),
  })
  if (!project.plan) throw new Error('Planner returned no plan')
  return {
    projectId: project.id,
    strategyId: project.plan.strategy_id,
    strategyName: project.plan.strategy_name,
    rationale: project.plan.rationale,
    plannerProvider: project.plan.planner_provider,
    shots: project.plan.shots.map(mapShot),
  }
}

export const getGenerationJob = (jobId: string) => request<JobResponse>(`/api/jobs/${jobId}`)

export const createVideoTask = (prompt: string, duration: number, ratio: string) =>
  request<VideoTaskResponse>('/api/videos', {
    method: 'POST',
    body: JSON.stringify({ prompt, duration, ratio, generate_audio: false }),
  })

export const getVideoTask = (taskId: string) =>
  request<VideoTaskResponse>(`/api/videos/${taskId}`)

