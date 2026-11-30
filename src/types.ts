export type Stage = 'brief' | 'concept' | 'storyboard' | 'generate' | 'export'

export type Brief = {
  brand: string
  product: string
  goal: string
  audience: string
  sellingPoint: string
  price: string
  cta: string
  style: string
}

export type Concept = {
  id: string
  title: string
  hook: string
  description: string
  mood: string
  duration: number
  cost: number
  risk: string
}

export type ShotStatus = 'ready' | 'queued' | 'generating' | 'review' | 'retry'

export type Shot = {
  id: string
  order: number
  title: string
  duration: number
  scene: string
  camera: string
  overlay: string
  status: ShotStatus
  progress: number
  retryCount: number
}
