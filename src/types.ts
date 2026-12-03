export type Stage = 'brief' | 'concept' | 'storyboard' | 'generate' | 'sound' | 'export'

export type VideoSettings = {
  aspectRatio: '9:16' | '16:9' | '1:1'
  resolution: '480P'
  frameRate: 24 | 25 | 30 | 60
  targetDuration: '自动' | '15 秒' | '20 秒' | '30 秒'
  quality: '标准' | '高清'
  codec: 'H.264' | 'H.265'
}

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

export type AudioPlan = {
  voiceover: string
  voiceStyle: string
  bgmMood: string
  soundEffects: string[]
}

export type Concept = {
  id: string
  strategy: string
  title: string
  hook: string
  description: string
  mood: string
  objective: string
  platform: string
  evidence: string
  assets: string[]
  beats: [string, string, string]
  duration: number
  cost: number
  risk: string
}

export type ShotStatus = 'ready' | 'queued' | 'generating' | 'review' | 'retry'
export type GenerationMethod = '文生视频' | '图生视频' | '真实素材运镜' | '确定性合成'
export type RiskLevel = '低' | '中' | '高'

export type Shot = {
  id: string
  order: number
  title: string
  duration: number
  scene: string
  camera: string
  overlay: string
  purpose: string
  evidence: string
  source: string
  generationMethod: GenerationMethod
  riskLevel: RiskLevel
  riskNote: string
  status: ShotStatus
  progress: number
  retryCount: number
}
