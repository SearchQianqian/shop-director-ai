import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, ArrowRight, Check, ChevronDown, CircleDollarSign, Clock3,
  Download, Film, ImagePlus, LoaderCircle, Menu, MoreHorizontal, Pencil,
  Pause, Play, Plus, RefreshCw, Save, Sparkles, Trash2, Upload, X,
  Bell, Eye, EyeOff, History, Layers3, LockKeyhole, LogOut, Mail,
  FileCheck2, Link2, RefreshCcw, Route, ScanSearch, Settings2,
  ShieldAlert, ShieldCheck, SlidersHorizontal, Target,
} from 'lucide-react'
import { buildConcepts, demoBrief, initialBrief } from './data'
import { backendEnabled, createAgentRun, createMediaMix, createVideoTask, createVoiceover, getSoundTemplates, getVideoTask } from './api'
import type { AudioTaskResponse, SoundTemplate, VideoTaskResponse } from './api'
import type { AudioPlan, Brief, Concept, GenerationMethod, Shot, Stage } from './types'
import type { VideoSettings } from './types'

const stages: { id: Stage; label: string; helper: string }[] = [
  { id: 'brief', label: '说清想法', helper: '商品与目标' },
  { id: 'concept', label: '选择创意', helper: '方向与预算' },
  { id: 'storyboard', label: '确认分镜', helper: '镜头与文案' },
  { id: 'generate', label: '生成镜头', helper: '进度与重试' },
  { id: 'sound', label: '声音包装', helper: '旁白与配乐' },
  { id: 'export', label: '完成成片', helper: '预览与导出' },
]

const stageIndex = (stage: Stage) => stages.findIndex((item) => item.id === stage)
const AUTH_TOKEN_KEY = 'shop-director-session'
const authApiUrl = import.meta.env.VITE_AUTH_API_URL?.replace(/\/$/, '')

function BrandMark({ className = '' }: { className?: string }) {
  return <svg className={`director-mark director-prism ${className}`} viewBox="0 0 48 48" role="img" aria-label="小店导演">
    <defs>
      <linearGradient id="prism-violet" x1="9" y1="7" x2="28" y2="25" gradientUnits="userSpaceOnUse">
        <stop stopColor="#C99AFF" />
        <stop offset="1" stopColor="#8B5CF6" />
      </linearGradient>
      <linearGradient id="prism-blue" x1="25" y1="17" x2="44" y2="34" gradientUnits="userSpaceOnUse">
        <stop stopColor="#7D75FF" />
        <stop offset="1" stopColor="#5269F3" />
      </linearGradient>
      <linearGradient id="prism-pink" x1="8" y1="23" x2="26" y2="45" gradientUnits="userSpaceOnUse">
        <stop stopColor="#ED68C9" />
        <stop offset="1" stopColor="#CB4DBB" />
      </linearGradient>
      <filter id="prism-soft-glow" x="-45%" y="-45%" width="190%" height="190%">
        <feGaussianBlur stdDeviation="2.4" result="blur" />
        <feFlood floodColor="#8C63FF" floodOpacity=".38" />
        <feComposite in2="blur" operator="in" />
        <feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
    </defs>
    <g filter="url(#prism-soft-glow)">
      <path d="M7 10.7c0-2.1 2.3-3.4 4.1-2.3L25 16.5l-7.8 4.7L7 15.2v-4.5Z" fill="url(#prism-violet)" />
      <path d="m25 16.5 15.8-9.2c1.8-1 4.1.3 4.1 2.4v12.7l-9 5.3V17.3L25 23.7v-7.2Z" fill="url(#prism-blue)" />
      <path d="m17.2 21.2 7.8 4.5v14.5c0 2.1-2.3 3.4-4.1 2.4L8.3 35.2A2.7 2.7 0 0 1 7 32.9V15.2l10.2 6Z" fill="url(#prism-pink)" />
      <path d="m25 25.7 10.9-6.4v8.4L25 34.1v-8.4Z" fill="#FFFFFF" />
      <circle cx="42.3" cy="7.3" r="3.1" fill="#61E8C8" stroke="#111018" strokeWidth="1.6" />
    </g>
  </svg>
}

const generationRates: Record<GenerationMethod, number> = {
  '文生视频': .18, '图生视频': .18, '真实素材运镜': .18, '确定性合成': 0,
}
const estimateShotCost = (shot: Pick<Shot, 'duration' | 'generationMethod'>) =>
  (shot.generationMethod === '确定性合成' ? shot.duration : Math.max(4, shot.duration)) * generationRates[shot.generationMethod]
const estimateProductionCost = (duration: number) => Math.min(15, Math.max(4, duration || 4)) * generationRates['文生视频']

const defaultShotNarration = (shot: Shot, brief: Brief) => {
  const brand = brief.brand || '这家小店'
  const product = brief.product || '本期新品'
  if (shot.order === 1) return `${brand}，今天上新。`
  if (shot.order === 2) return `${product}，正式登场。`
  if (shot.order === 3) return brief.price ? `新品价 ${brief.price}。` : `${brief.sellingPoint || '细节见真章'}。`
  if (shot.order === 4) return '一口就懂它的特别。'
  return brief.cta ? `${brief.cta.replace(/[。！？!?]+$/u, '')}。` : `来${brand}尝尝。`
}

const voiceBudgetForShot = (shot: Pick<Shot, 'duration'>) => Math.max(1, shot.duration - 1)
const narrationFallbacks = (shot: Pick<Shot, 'order'>, brief: Brief) => {
  const brand = brief.brand || '小店'
  const product = brief.product || '新品'
  const options: Record<number, string[]> = {
    1: [`${brand}今天上新。`, '今天有新品。', '从这一杯开始。'],
    2: [`${product}登场。`, '新品登场。', '主角来了。'],
    3: [brief.price ? `新品价${brief.price}。` : '', brief.sellingPoint ? `${brief.sellingPoint}。` : '', '细节见真章。', '认真做好每一步。'],
    4: ['一口就懂它的特别。', '一试就懂。', '好味道会说话。'],
    5: [brief.cta ? `${brief.cta.replace(/[。！？!?]+$/u, '')}。` : '', `来${brand}尝尝。`, '现在就来尝尝。', '等你来发现。'],
  }
  return (options[shot.order] || ['值得一试。']).filter(Boolean)
}
const narrationKey = (text: string) => text.replace(/[\s，、；：。！？,.!?]/gu, '').toLowerCase()
const fitNarrationToBudget = (text: string, shot: Pick<Shot, 'duration' | 'order'>, brief: Brief) => {
  const clean = text.trim().replace(/\s+/g, '')
  const maxChars = Math.max(5, Math.floor(voiceBudgetForShot(shot) * 4.2))
  if (clean.length <= maxChars) return clean

  // Keep complete semantic units. Never cut narration in the middle of a word or sentence.
  const clauses = clean.split(/[，、；：。！？,.!?]+/u).map((item) => item.trim()).filter(Boolean)
  const completeClause = clauses.find((item) => item.length >= 4 && item.length + 1 <= maxChars)
  if (completeClause) return `${completeClause}。`

  return narrationFallbacks(shot, brief).find((item) => item.length <= maxChars) || '值得一试。'
}

const buildShots = (brief: Brief, concept: Concept, assetCount: number): Shot[] => {
  const source = (index: number, fallback: string) => assetCount > index ? `已上传素材 ${String(index + 1).padStart(2, '0')}` : `待上传：${fallback}`
  return [
    { id:'s1', order:1, title:'建立场景', duration:4, scene:concept.beats[0], camera:'中近景，固定机位后轻微推进', overlay:concept.hook, purpose:'用熟悉情境抓住目标顾客', evidence:`目标顾客：${brief.audience || '待补充'}`, source:source(2,'真实使用场景'), generationMethod:assetCount > 2 ? '真实素材运镜' : '文生视频', riskLevel:'中', riskNote:'氛围不能遮蔽商品主题', status:'ready', progress:0, retryCount:0 },
    { id:'s2', order:2, title:'商品登场', duration:4, scene:`展示${brief.product || '商品'}的整体外观和使用环境。`, camera:'中景跟随，慢速前移', overlay:'', purpose:'让顾客清楚看见真实商品', evidence:`商品主体：${brief.product}`, source:source(0,'商品正面图'), generationMethod:'图生视频', riskLevel:assetCount ? '中' : '高', riskNote:assetCount ? '重点检查包装与Logo一致性' : '缺少商品参考图，禁止直接生成', status:'ready', progress:0, retryCount:0 },
    { id:'s3', order:3, title:'核心卖点', duration:5, scene:concept.beats[1], camera:'微距特写，轻微慢动作', overlay:concept.evidence, purpose:'把核心卖点转化为视觉证据', evidence:concept.evidence, source:source(1,'商品细节或制作过程'), generationMethod:'图生视频', riskLevel:assetCount > 1 ? '中' : '高', riskNote:assetCount > 1 ? '复核材质、液体和细节真实性' : '卖点缺乏对应素材，建议补充', status:'ready', progress:0, retryCount:0 },
    { id:'s4', order:4, title:'使用体验', duration:3, scene:`目标顾客自然体验${brief.product || '商品'}，呈现真实反馈。`, camera:'侧面近景，轻微环绕', overlay:'', purpose:'让卖点落到真实使用体验', evidence:`${brief.audience || '顾客'}使用${brief.product}`, source:source(2,'人物使用场景'), generationMethod:assetCount > 2 ? '真实素材运镜' : '文生视频', riskLevel:'中', riskNote:'人物动作保持简单，避免手部错误', status:'ready', progress:0, retryCount:0 },
    { id:'s5', order:5, title:'动态收尾', duration:3, scene:`镜头沿${brief.product || '商品'}缓慢推进并轻微侧移，以自然动作完成收尾。`, camera:'低机位缓慢推进，轻微侧移后自然停住', overlay:[brief.price,brief.cta].filter(Boolean).join('｜'), purpose:'用动态产品镜头完成记忆强化与行动引导', evidence:[brief.price,brief.cta].filter(Boolean).join('；'), source:source(0,'商品主图'), generationMethod:'图生视频', riskLevel:'中', riskNote:'保持主体稳定，收尾继续运动但避免快速旋转', status:'ready', progress:0, retryCount:0 },
  ]
}

const fitShotsToDuration = (shots: Shot[], limit = 15): Shot[] => {
  const total = shots.reduce((sum, shot) => sum + shot.duration, 0)
  if (!shots.length || total === limit) return shots
  const durations = shots.map(() => 2)
  let remaining = Math.max(0, limit - durations.reduce((sum, item) => sum + item, 0))
  const priority = shots.map((shot, index) => ({ index, weight: shot.duration / total }))
    .sort((a, b) => b.weight - a.weight)
  let cursor = 0
  while (remaining > 0) {
    durations[priority[cursor % priority.length].index] += 1
    cursor += 1
    remaining -= 1
  }
  return shots.map((shot, index) => ({ ...shot, duration: durations[index] }))
}

function App() {
  const [session, setSession] = useState(() => sessionStorage.getItem(AUTH_TOKEN_KEY) || '')

  const enterStudio = (token: string) => {
    sessionStorage.setItem(AUTH_TOKEN_KEY, token)
    setSession(token)
  }

  const logout = () => {
    sessionStorage.removeItem(AUTH_TOKEN_KEY)
    setSession('')
  }

  return session
    ? <StudioApp onLogout={logout} demoMode={session === 'local-demo'} />
    : <LoginScreen onAuthenticated={enterStudio} />
}

function LoginScreen({ onAuthenticated }: { onAuthenticated: (token: string) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!authApiUrl) return
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`${authApiUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await response.json()
      if (!response.ok || !data.token) throw new Error(data.message || '账号或密码不正确')
      onAuthenticated(data.token)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '登录失败，请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  return <main className="login-page">
    <div className="login-atmosphere" aria-hidden="true"><i /><i /><i /><span /></div>
    <section className="login-story">
      <div className="login-brand"><BrandMark /><strong>小店导演</strong></div>
      <div className="login-message">
        <h1>让一个好想法，<br />成为一支好视频。</h1>
      </div>
    </section>
    <section className="login-panel">
      <form className="login-card" onSubmit={submit}>
        <div className="login-card-head"><span><LockKeyhole size={18} /></span><div><h2>登录工作台</h2><p>仅授权账号可以调用生成服务</p></div></div>
        {authApiUrl ? <>
          <label><span>账号</span><div className="login-input"><Mail size={15} /><input type="text" inputMode="tel" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="请输入授权账号" required /></div></label>
          <label><span>密码</span><div className="login-input"><LockKeyhole size={15} /><input type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="请输入密码" required /><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? '隐藏密码' : '显示密码'}>{showPassword ? <EyeOff size={15} /> : <Eye size={15} />}</button></div></label>
          {error && <p className="login-error">{error}</p>}
          <button className="login-submit" disabled={loading}>{loading ? <><LoaderCircle className="spin" size={16} />正在验证</> : <>进入工作台<ArrowRight size={16} /></>}</button>
        </> : <>
          <div className="auth-pending"><ShieldCheck size={20} /><strong>付费能力尚未开放</strong><p>当前版本没有配置生成服务，因此不会产生费用。服务端鉴权部署后，这里将启用你的专属账号。</p></div>
          <button type="button" className="login-submit" onClick={() => onAuthenticated('local-demo')}>进入安全演示模式<ArrowRight size={16} /></button>
        </>}
      </form>
    </section>
  </main>
}

function StudioApp({ onLogout, demoMode }: { onLogout: () => void; demoMode: boolean }) {
  const [stage, setStage] = useState<Stage>('brief')
  const [brief, setBrief] = useState<Brief>(initialBrief)
  const [selectedConceptId, setSelectedConceptId] = useState('emotion')
  const [shots, setShots] = useState<Shot[]>([])
  const [assets, setAssets] = useState<string[]>([])
  const [mobileNav, setMobileNav] = useState(false)
  const [toast, setToast] = useState('')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [agentLaunching, setAgentLaunching] = useState(false)
  const [backendConnected, setBackendConnected] = useState(false)
  const [plannerProvider, setPlannerProvider] = useState('local-rules')
  const [plannerRationale, setPlannerRationale] = useState('')
  const [videoTask, setVideoTask] = useState<VideoTaskResponse | null>(null)
  const [videoError, setVideoError] = useState('')
  const [audioPlan, setAudioPlan] = useState<AudioPlan>({ voiceover: '', voiceStyle: '自然、温暖、可信', bgmMood: '轻快、克制、不抢旁白', soundEffects: [] })
  const [audioTask, setAudioTask] = useState<AudioTaskResponse | null>(null)
  const [shotAudioTasks, setShotAudioTasks] = useState<Record<string, AudioTaskResponse>>({})
  const [audioBusy, setAudioBusy] = useState(false)
  const [mixing, setMixing] = useState(false)
  const [mixedVideoUrl, setMixedVideoUrl] = useState('')
  const [soundTemplates, setSoundTemplates] = useState<SoundTemplate[]>([])
  const [selectedSoundId, setSelectedSoundId] = useState('')
  const [shotVoiceovers, setShotVoiceovers] = useState<Record<string, string>>({})
  const [videoSettings, setVideoSettings] = useState<VideoSettings>({
    aspectRatio: '9:16', resolution: '480P', frameRate: 30,
    targetDuration: '20 秒', quality: '高清', codec: 'H.264',
  })
  const timers = useRef<number[]>([])
  const targetDurationSeconds = videoSettings.targetDuration === '15 秒' ? 15 : videoSettings.targetDuration === '30 秒' ? 30 : 20

  const totalDuration = useMemo(() => shots.reduce((sum, shot) => sum + shot.duration, 0), [shots])
  const estimatedCost = useMemo(() => Number(estimateProductionCost(totalDuration).toFixed(2)), [totalDuration])
  const completion = useMemo(() => shots.filter((shot) => shot.status === 'review').length, [shots])
  const hasBrief = Boolean(brief.product.trim() || brief.goal.trim() || assets.length)
  const briefReady = Boolean(brief.goal.trim() || assets.length)
  const conceptOptions = useMemo(() => buildConcepts(brief), [brief])
  const selectedConcept = conceptOptions.find((concept) => concept.id === selectedConceptId) || conceptOptions[0]

  useEffect(() => () => timers.current.forEach(window.clearTimeout), [])

  useEffect(() => {
    setShotVoiceovers((current) => {
      const next = { ...current }
      shots.forEach((shot) => { if (!(shot.id in next)) next[shot.id] = defaultShotNarration(shot, brief) })
      return next
    })
  }, [shots, brief])

  useEffect(() => {
    if (!backendConnected || stage !== 'sound') return
    let active = true
    getSoundTemplates(audioPlan.bgmMood).then((templates) => {
      if (!active) return
      setSoundTemplates(templates)
      setSelectedSoundId((current) => templates.some((item) => item.id === current) ? current : templates[0]?.id || '')
    }).catch(() => undefined)
    return () => { active = false }
  }, [audioPlan.bgmMood, backendConnected, stage])

  const notify = (message: string) => {
    setToast(message)
    const timer = window.setTimeout(() => setToast(''), 2400)
    timers.current.push(timer)
  }

  const goTo = (target: Stage) => {
    if (target !== 'brief' && !briefReady) {
      notify('先描述创作目标或上传商品素材')
      return
    }
    if (target === 'sound' && videoTask?.status !== 'succeeded') {
      notify('请先生成并确认分镜视频')
      return
    }
    if (target === 'export' && !mixedVideoUrl) {
      notify('请先完成旁白与配乐包装')
      return
    }
    if (['storyboard', 'generate', 'sound', 'export'].includes(target) && shots.length === 0) setShots(fitShotsToDuration(buildShots(brief, selectedConcept, assets.length), targetDurationSeconds))
    setStage(target)
    setMobileNav(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const next = () => {
    const index = stageIndex(stage)
    if (stage === 'brief' && !briefReady) {
      notify('请先描述创作目标或上传商品素材')
      return
    }
    if (stage === 'concept' && shots.length === 0) setShots(fitShotsToDuration(buildShots(brief, selectedConcept, assets.length), targetDurationSeconds))
    if (index < stages.length - 1) goTo(stages[index + 1].id)
  }

  const previous = () => {
    const index = stageIndex(stage)
    if (index > 0) goTo(stages[index - 1].id)
  }

  const handleAssets = (files: FileList | null) => {
    if (!files) return
    const urls = Array.from(files).slice(0, 5 - assets.length).map(URL.createObjectURL)
    setAssets((current) => [...current, ...urls].slice(0, 5))
    notify(`已加入 ${urls.length} 张素材`)
  }

  const updateShot = (id: string, patch: Partial<Shot>) => {
    setShots((current) => current.map((shot) => shot.id === id ? { ...shot, ...patch } : shot))
  }

  const removeShot = (id: string) => {
    setShots((current) => current.filter((shot) => shot.id !== id).map((shot, index) => ({ ...shot, order: index + 1 })))
  }

  const addShot = () => {
    const order = shots.length + 1
    setShots((current) => [...current, {
      id: `s${Date.now()}`, order, title: '补充镜头', duration: 3,
      scene: '描述这个镜头中需要出现的主体、动作与环境。',
      camera: '中景，固定机位', overlay: '', purpose: '补充叙事信息', evidence: '待指定',
      source: '待选择素材', generationMethod: '文生视频', riskLevel: '中', riskNote: '需要确认镜头必要性',
      status: 'ready', progress: 0, retryCount: 0,
    }])
  }

  const simulateGeneration = (draft: Shot[] = shots) => {
    setStage('generate')
    setShots(draft.map((shot) => ({ ...shot, status: 'queued', progress: 8 })))
    window.scrollTo({ top: 0, behavior: 'smooth' })
    draft.forEach((shot, index) => {
      const start = window.setTimeout(() => updateShot(shot.id, { status: 'generating', progress: 48 }), 500 + index * 500)
      const end = window.setTimeout(() => updateShot(shot.id, { status: 'review', progress: 100 }), 1900 + index * 650)
      timers.current.push(start, end)
    })
  }

  const runAgent = async () => {
    if (!briefReady) {
      notify('请先说一句想做什么，或上传商品素材')
      return
    }
    setAgentLaunching(true)
    if (backendEnabled) {
      try {
        const run = await createAgentRun(brief, assets.length)
        setSelectedConceptId(run.strategyId)
        setBackendConnected(true)
        setPlannerProvider(run.plannerProvider)
        setPlannerRationale(run.rationale)
        setAudioPlan(run.audioPlan)
        setStage('generate')
        setShots(fitShotsToDuration(run.shots, targetDurationSeconds).map((shot) => ({ ...shot, status: 'ready', progress: 0 })))
        setVideoTask(null)
        setVideoError('')
        setAudioTask(null)
        setMixedVideoUrl('')
        notify(`AI 导演已选择“${run.strategyName}”，确认预算后开始生成`)
        window.scrollTo({ top: 0, behavior: 'smooth' })
        setAgentLaunching(false)
        return
      } catch {
        notify('后端暂不可用，已切换为本地演示规划')
      }
    }
    const inferredId = brief.price || brief.cta ? 'conversion' : brief.sellingPoint ? 'proof' : 'emotion'
    const inferredConcept = conceptOptions.find((concept) => concept.id === inferredId) || conceptOptions[0]
    const draft = fitShotsToDuration(buildShots(brief, inferredConcept, assets.length), targetDurationSeconds)
    setSelectedConceptId(inferredConcept.id)
    setBackendConnected(false)
    setPlannerProvider('local-rules')
    setPlannerRationale('根据输入信息选择了风险最低、最容易验证的创意路径。')
    setAudioPlan({
      voiceover: `${brief.product || '这款商品'}，${brief.sellingPoint || '值得被认真看见'}。${brief.cta || '欢迎了解详情'}。`,
      voiceStyle: '自然、温暖、可信', bgmMood: '轻快、生活感、克制', soundEffects: ['环境氛围声', '商品使用细节声'],
    })
    simulateGeneration(draft)
    setAgentLaunching(false)
  }

  const startRealVideo = async () => {
    if (!backendConnected || ['submitted', 'queued', 'processing'].includes(videoTask?.status || '')) return
    setStage('generate')
    const duration = Math.min(15, Math.max(4, totalDuration || 4))
    const prompt = [
      brief.goal,
      `商品：${brief.product || '商品'}。品牌：${brief.brand || '小店'}。`,
      brief.sellingPoint ? `核心卖点：${brief.sellingPoint}。` : '',
      `画面规划：${shots.map((shot) => `${shot.title}：${shot.scene}；${shot.camera}`).join(' ')}`,
      '真实商业广告质感，主体造型稳定，镜头运动平稳，不在画面中生成文字、价格或标志。',
    ].filter(Boolean).join(' ')
    setVideoError('')
    setShots((current) => current.map((shot) => ({ ...shot, status: 'queued', progress: 8 })))
    try {
      const task = await createVideoTask(prompt, duration, videoSettings.aspectRatio)
      setVideoTask(task)
      setShots((current) => current.map((shot) => ({ ...shot, status: 'generating', progress: 45 })))
      const timer = window.setInterval(async () => {
        try {
          const current = await getVideoTask(task.task_id)
          setVideoTask(current)
          if (current.status === 'succeeded') {
            window.clearInterval(timer)
            setShots((items) => items.map((shot) => ({ ...shot, status: 'review', progress: 100 })))
            notify('画面生成完成，继续添加旁白和配乐')
            const soundTimer = window.setTimeout(() => document.getElementById('sound-director')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 500)
            timers.current.push(soundTimer)
          } else if (current.status === 'failed' || current.status === 'cancelled') {
            window.clearInterval(timer)
            setVideoError(current.error || '视频生成失败，请稍后重试')
            setShots((items) => items.map((shot) => ({ ...shot, status: 'retry', progress: 0 })))
          }
        } catch (reason) {
          window.clearInterval(timer)
          setVideoError(reason instanceof Error ? reason.message : '任务状态查询失败')
        }
      }, 4000)
      timers.current.push(timer)
    } catch (reason) {
      setVideoError(reason instanceof Error ? reason.message : '视频任务创建失败')
      setShots((current) => current.map((shot) => ({ ...shot, status: 'ready', progress: 0 })))
    }
  }

  const retryShot = (id: string) => {
    const target = shots.find((shot) => shot.id === id)
    if (!target) return
    updateShot(id, { status: 'generating', progress: 36, retryCount: target.retryCount + 1 })
    notify(`正在重试，预计新增 ¥${estimateShotCost(target).toFixed(2)}`)
    const timer = window.setTimeout(() => updateShot(id, { status: 'review', progress: 100 }), 1800)
    timers.current.push(timer)
  }

  const generateVoiceover = async () => {
    const voicedShots = shots.filter((shot) => shotVoiceovers[shot.id]?.trim())
    if (!voicedShots.length || audioBusy) return
    setAudioBusy(true)
    try {
      const usedNarrations = new Set<string>()
      const fittedVoiceovers = Object.fromEntries(voicedShots.map((shot) => {
        const maxChars = Math.max(5, Math.floor(voiceBudgetForShot(shot) * 4.2))
        let fitted = fitNarrationToBudget(shotVoiceovers[shot.id], shot, brief)
        if (usedNarrations.has(narrationKey(fitted))) {
          fitted = narrationFallbacks(shot, brief).find((item) => item.length <= maxChars && !usedNarrations.has(narrationKey(item))) || `第${shot.order}镜，值得一看。`
        }
        usedNarrations.add(narrationKey(fitted))
        return [shot.id, fitted]
      }))
      const results = await Promise.all(voicedShots.map(async (shot) => [shot.id, await createVoiceover(fittedVoiceovers[shot.id])] as const))
      const tasks = Object.fromEntries(results)
      const narration = voicedShots.map((shot) => fittedVoiceovers[shot.id]).join(' ')
      setShotVoiceovers((current) => ({ ...current, ...fittedVoiceovers }))
      setShotAudioTasks(tasks)
      setAudioTask(results[0]?.[1] || null)
      setAudioPlan((current) => ({ ...current, voiceover: narration }))
      setMixedVideoUrl('')
      const shortened = voicedShots.filter((shot) => fittedVoiceovers[shot.id] !== shotVoiceovers[shot.id].trim()).length
      notify(`${results.length} 段旁白已生成${shortened ? `，其中 ${shortened} 段已按镜头时长精简` : ''}`)
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : '旁白生成失败')
    } finally {
      setAudioBusy(false)
    }
  }

  const mixVoiceover = async (musicVolume = 0.2) => {
    const firstVoice = Object.values(shotAudioTasks)[0]?.audio_url || audioTask?.audio_url
    if (!videoTask?.video_url || !firstVoice || mixing) return
    setMixing(true)
    try {
      const music = soundTemplates.find((item) => item.id === selectedSoundId)
      const sourceVideoDuration = Math.min(15, Math.max(4, totalDuration || 4))
      const finalDuration = Math.max(sourceVideoDuration, targetDurationSeconds)
      const result = await createMediaMix(videoTask.video_url, firstVoice, music?.preview_url || '', finalDuration, sourceVideoDuration, {
        voiceoverText: shots.map((shot) => shotVoiceovers[shot.id]?.trim()).filter(Boolean).join(' '),
        brand: brief.brand,
        product: brief.product,
        price: brief.price,
        cta: brief.cta,
        segments: shots.map((shot, index) => ({
          order: shot.order,
          start_seconds: shots.slice(0, index).reduce((sum, item) => sum + item.duration, 0),
          duration_seconds: shot.duration,
          narration: shotVoiceovers[shot.id] || '',
          overlay: '',
          voice_url: shotAudioTasks[shot.id]?.audio_url,
        })),
      }, musicVolume)
      setMixedVideoUrl(result.media_url)
      notify(music ? `已逐镜对齐旁白并加入“${music.name}”` : '已完成逐镜旁白对齐')
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : '音视频合成失败')
    } finally {
      setMixing(false)
    }
  }

  const downloadFinalVideo = async () => {
    if (!mixedVideoUrl) {
      notify('请先在声音导演中完成成片包装')
      return
    }
    try {
      const response = await fetch(mixedVideoUrl)
      if (!response.ok) throw new Error('下载失败')
      const blobUrl = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a')
      anchor.href = blobUrl
      anchor.download = `${brief.product || '小店视频'}-成片.mp4`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
      notify('MP4 已开始下载')
    } catch {
      window.open(mixedVideoUrl, '_blank', 'noopener,noreferrer')
      notify('已打开成片，可通过浏览器保存视频')
    }
  }

  const continueToSound = () => {
    if (videoTask?.status !== 'succeeded') {
      notify('请等待镜头生成完成后再进入声音包装')
      return
    }
    goTo('sound')
  }

  return (
    <div className={`app-shell ${stage === 'brief' ? 'home-mode' : ''}`}>
      <header className="topbar">
        <button className="brand" onClick={() => goTo('brief')} aria-label="返回项目起点">
          <span className="brand-mark"><BrandMark /></span>
          <span><strong>小店导演</strong><small>Shop Director</small></span>
        </button>
        <div className="project-title">
          <span className="status-dot" />
          <span>{brief.product ? `${brief.product} · 创作项目` : '未命名创作项目'}</span>
          <button aria-label="展开项目菜单"><ChevronDown size={15} /></button>
        </div>
        <div className="top-actions">
          <button className="top-tool" aria-label="生成历史"><History size={16} /><span>历史</span></button>
          <button className="top-tool" aria-label="通知"><Bell size={16} /></button>
          <button className="quiet-button" onClick={() => notify('草稿已保存')}><Save size={16} />保存草稿</button>
          {demoMode && <span className="demo-badge">安全演示</span>}
          <button className="avatar" onClick={onLogout} aria-label="退出登录" title="退出登录"><LogOut size={14} /></button>
          <button className="icon-button mobile-menu" onClick={() => setMobileNav(true)} aria-label="打开步骤导航"><Menu size={19} /></button>
        </div>
      </header>

      <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>
        <div className="sidebar-head">
          <span>Agent 制作</span>
          <button className="icon-button mobile-menu" onClick={() => setMobileNav(false)} aria-label="关闭步骤导航"><X size={18} /></button>
        </div>
        <nav>
          {stages.filter((item) => ['brief', 'generate', 'sound', 'export'].includes(item.id)).map((item, index) => {
            const current = stage === item.id
            const mainOrder = ['brief', 'generate', 'sound', 'export']
            const complete = mainOrder.indexOf(item.id) < mainOrder.indexOf(stage)
            return (
              <button key={item.id} className={`stage-link ${current ? 'active' : ''}`} onClick={() => goTo(item.id)}>
                <span className="stage-number">{complete ? <Check size={14} /> : index + 1}</span>
                <span><strong>{item.label}</strong><small>{item.helper}</small></span>
              </button>
            )
          })}
        </nav>
        <div className="sidebar-note">
          <span>默认自动完成</span>
          <p>Agent 会选择策略、规划镜头并分配生成工具。只有价格、事实和预算需要你最终确认。</p>
        </div>
      </aside>
      {mobileNav && <button className="scrim" onClick={() => setMobileNav(false)} aria-label="关闭导航遮罩" />}

      <main className="workspace">
        {stage === 'brief' && <BriefStep brief={brief} setBrief={setBrief} assets={assets} setAssets={setAssets} handleAssets={handleAssets} videoSettings={videoSettings} onLaunch={runAgent} briefReady={briefReady} launching={agentLaunching} />}
        {stage === 'concept' && <ConceptStep brief={brief} concepts={conceptOptions} selected={selectedConcept} onSelect={(concept) => { setSelectedConceptId(concept.id); setShots([]) }} onRefresh={() => { setSelectedConceptId('emotion'); setShots([]); notify('已根据当前商品信息更新三套方向') }} />}
        {stage === 'storyboard' && <StoryboardStep shots={shots} updateShot={updateShot} removeShot={removeShot} addShot={addShot} totalDuration={totalDuration} plannerProvider={plannerProvider} />}
        {stage === 'generate' && <GenerateStep brief={brief} shots={shots} updateShot={updateShot} removeShot={removeShot} addShot={addShot} retryShot={retryShot} completion={completion} concept={selectedConcept} onEditConcept={() => goTo('concept')} onEditStoryboard={() => goTo('storyboard')} backendConnected={backendConnected} plannerProvider={plannerProvider} plannerRationale={plannerRationale} videoTask={videoTask} videoError={videoError} audioPlan={audioPlan} setAudioPlan={setAudioPlan} shotVoiceovers={shotVoiceovers} setShotVoiceovers={setShotVoiceovers} audioTask={audioTask} shotAudioTasks={shotAudioTasks} audioBusy={audioBusy} generateVoiceover={generateVoiceover} mixing={mixing} mixVoiceover={mixVoiceover} mixedVideoUrl={mixedVideoUrl} soundTemplates={soundTemplates} selectedSoundId={selectedSoundId} setSelectedSoundId={setSelectedSoundId} />}
        {stage === 'sound' && <SoundStep brief={brief} shots={shots} audioPlan={audioPlan} setAudioPlan={setAudioPlan} shotVoiceovers={shotVoiceovers} setShotVoiceovers={setShotVoiceovers} audioTask={audioTask} shotAudioTasks={shotAudioTasks} audioBusy={audioBusy} generateVoiceover={generateVoiceover} mixing={mixing} mixVoiceover={mixVoiceover} mixedVideoUrl={mixedVideoUrl} soundTemplates={soundTemplates} selectedSoundId={selectedSoundId} setSelectedSoundId={setSelectedSoundId} />}
        {stage === 'export' && <ExportStep brief={brief} shots={shots} totalDuration={totalDuration} notify={notify} videoSettings={videoSettings} videoUrl={mixedVideoUrl} />}
      </main>

      <aside className="inspector">
        <div className="inspector-title"><span><SlidersHorizontal size={15} />生成设置</span><button aria-label="设置"><Settings2 size={15} /></button></div>
        <div className={`model-select ${hasBrief ? '' : 'empty'}`}><small>视频生成服务</small><strong>{hasBrief ? '智能视频生成' : '尚未匹配'}</strong><span>{hasBrief ? '480P · 服务已连接' : '待输入'}</span>{!hasBrief && <p>填写创作意图后自动匹配</p>}</div>
        <div className="settings-group">
          <span className="inspector-label">创作设置</span>
          <label><span>画幅</span><select value={videoSettings.aspectRatio} onChange={(e) => setVideoSettings({ ...videoSettings, aspectRatio: e.target.value as VideoSettings['aspectRatio'] })}><option>9:16</option><option>16:9</option><option>1:1</option></select></label>
          <label><span>目标时长</span><select value={videoSettings.targetDuration} onChange={(e) => setVideoSettings({ ...videoSettings, targetDuration: e.target.value as VideoSettings['targetDuration'] })}><option>自动</option><option>15 秒</option><option>20 秒</option><option>30 秒</option></select></label>
        </div>
        <button className={`advanced-trigger ${advancedOpen ? 'open' : ''}`} onClick={() => setAdvancedOpen(!advancedOpen)}><span>高级导出设置</span><ChevronDown size={14} /></button>
        {advancedOpen && <div className="settings-group advanced-settings">
          <label><span>分辨率</span><select value={videoSettings.resolution} onChange={(e) => setVideoSettings({ ...videoSettings, resolution: e.target.value as VideoSettings['resolution'] })}><option>480P</option></select></label>
          <label><span>帧率</span><select value={videoSettings.frameRate} onChange={(e) => setVideoSettings({ ...videoSettings, frameRate: Number(e.target.value) as VideoSettings['frameRate'] })}><option value="24">24 FPS</option><option value="25">25 FPS</option><option value="30">30 FPS</option><option value="60">60 FPS</option></select></label>
          <label><span>质量</span><select value={videoSettings.quality} onChange={(e) => setVideoSettings({ ...videoSettings, quality: e.target.value as VideoSettings['quality'] })}><option>标准</option><option>高清</option></select></label>
          <label><span>编码</span><select value={videoSettings.codec} onChange={(e) => setVideoSettings({ ...videoSettings, codec: e.target.value as VideoSettings['codec'] })}><option>H.264</option><option>H.265</option></select></label>
          <p className="settings-note">默认生成 20 秒动态画面；当前仅进行逐镜旁白与配乐混音，不叠加字幕和画面文案。</p>
        </div>}
        <div className="inspector-block">
          <span className="inspector-label">本次制作</span>
          <div className="metric-row"><span><Clock3 size={15} />总时长</span><strong>{shots.length ? `${totalDuration} 秒` : '—'}</strong></div>
          <div className="metric-row"><span><Film size={15} />镜头</span><strong>{shots.length ? `${shots.length} 个` : '—'}</strong></div>
          <div className="metric-row"><span><CircleDollarSign size={15} />预估费用</span><strong>{shots.length ? `¥${estimatedCost}` : '—'}</strong></div>
        </div>
        <div className="budget-track"><span style={{ width: `${Math.min(estimatedCost / 10 * 100, 100)}%` }} /></div>
        <p className="budget-copy">预算上限 ¥10.00 · 修改文字和顺序不产生生成费用</p>
        <div className="inspector-block asset-summary">
          <span className="inspector-label">真实素材</span>
          <strong>{assets.length || 0} / 5</strong>
          <p>{assets.length ? '生成时优先保持商品主体。' : '建议上传真实商品图，提高一致性。'}</p>
        </div>
      </aside>

      <footer className="actionbar">
        <button className="secondary-button" onClick={stage === 'generate' ? () => goTo('brief') : previous} disabled={stage === 'brief'}><ArrowLeft size={17} />{stage === 'generate' ? '修改需求' : '上一步'}</button>
        <span className="action-hint">{stages[stageIndex(stage)].helper}</span>
        {stage === 'storyboard' ? (
          <button className="primary-button" onClick={startRealVideo} disabled={!backendConnected}><Sparkles size={17} />确认预算并生成</button>
        ) : stage === 'generate' ? (
          videoTask?.status === 'succeeded'
            ? <button className="primary-button" onClick={continueToSound}><Layers3 size={17} />确认镜头，下一步</button>
            : <button className="primary-button" onClick={startRealVideo} disabled={!backendConnected || ['submitted', 'queued', 'processing'].includes(videoTask?.status || '')}>{['submitted', 'queued', 'processing'].includes(videoTask?.status || '') ? <><LoaderCircle className="spin" size={17} />视频生成中</> : <><Sparkles size={17} />确认约 ¥{(Math.min(15, Math.max(4, totalDuration || 4)) * .18).toFixed(2)} 并生成</>}</button>
        ) : stage === 'sound' ? (
          <button className="primary-button" onClick={() => goTo('export')} disabled={!mixedVideoUrl}><Film size={17} />{mixedVideoUrl ? '查看成片' : '完成包装后继续'}</button>
        ) : stage === 'export' ? (
          <button className="primary-button" onClick={downloadFinalVideo} disabled={!mixedVideoUrl}><Download size={17} />导出 MP4</button>
        ) : stage === 'brief' ? (
          <button className="primary-button agent-launch" onClick={runAgent} disabled={!briefReady}><Sparkles size={17} />交给 Agent 自动制作</button>
        ) : (
          <button className="primary-button" onClick={next}>保存调整并继续<ArrowRight size={17} /></button>
        )}
      </footer>
      {toast && <div className="toast"><Check size={16} />{toast}</div>}
    </div>
  )
}

function StepHeading({ kicker, title, copy }: { kicker: string; title: string; copy: string }) {
  return <div className="step-heading"><span>{kicker}</span><h1>{title}</h1><p>{copy}</p></div>
}

function BriefStep({ brief, setBrief, assets, setAssets, handleAssets, videoSettings, onLaunch, briefReady, launching }: {
  brief: Brief; setBrief: (value: Brief) => void; assets: string[]; setAssets: (value: string[]) => void;
  handleAssets: (files: FileList | null) => void; videoSettings: VideoSettings; onLaunch: () => void; briefReady: boolean; launching: boolean
}) {
  const field = (key: keyof Brief, value: string) => setBrief({ ...brief, [key]: value })
  return <section className="agent-home">
    <div className="agent-home-heading">
      <span><Sparkles size={14} />小店导演 Agent</span>
      <h1>一个想法，直接变成一支视频。</h1>
    </div>

    <div className="agent-composer">
      <div className="composer-question"><Target size={15} /><span>卖什么、卖给谁、希望顾客做什么？</span></div>
      <div className="composer-assets">
        {assets.map((asset, index) => <div className="composer-thumb" key={asset}><img src={asset} alt={`商品素材 ${index + 1}`} /><button onClick={() => setAssets(assets.filter((_, i) => i !== index))} aria-label="移除素材"><X size={12} /></button></div>)}
        {assets.length < 5 && <label className="composer-upload"><ImagePlus size={18} /><span>{assets.length ? '继续添加' : '上传商品图'}</span><input type="file" accept="image/*" multiple onChange={(e) => handleAssets(e.target.files)} /></label>}
        {!assets.length && <small>建议上传 1–3 张真实商品或门店图片</small>}
      </div>
      <textarea rows={5} value={brief.goal} onChange={(e) => field('goal', e.target.value)} placeholder="描述你想要的视频，例如：为秋季新品桂花拿铁做一支 20 秒竖屏视频，吸引附近上班族本周到店尝鲜……" />
      <div className="composer-footer">
        <div className="quick-settings"><span>{videoSettings.aspectRatio}</span><span>{videoSettings.targetDuration === '自动' ? '自动时长' : videoSettings.targetDuration}</span><span>智能生成</span></div>
        <button className="agent-create-button" onClick={onLaunch} disabled={!briefReady || launching}>{launching ? <><LoaderCircle className="spin" size={16} />正在创建任务</> : <><Sparkles size={16} />开始制作</>}</button>
      </div>
    </div>

    {assets.length > 0 && <div className="asset-understanding"><ScanSearch size={14} /><span>已读取 {assets.length} 张素材，生成时会优先保持商品外观；商品名称和卖点由你最终确认。</span></div>}

    <div className="prompt-suggestions">
      <span>试试</span>
      <button onClick={() => setBrief(demoBrief)}>咖啡新品到店推广</button>
      <button onClick={() => field('goal', '根据我上传的商品图，制作一支突出质感与核心卖点的20秒竖屏带货视频。')}>商品卖点展示</button>
      <button onClick={() => field('goal', '制作一支节奏明快的门店活动视频，准确展示优惠信息并引导顾客到店。')}>门店活动引流</button>
    </div>

    <details className="brief-details">
      <summary><span><SlidersHorizontal size={14} />更多控制</span><small>品牌、卖点、价格与行动指引</small><ChevronDown size={15} /></summary>
      <div className="brief-fields-panel">
      <div className="panel-heading"><span>商品信息</span><small>用于生成脚本与镜头方案</small></div>
      <div className="form-grid">
      <label><span>品牌或小店名称</span><input placeholder="例如：转角咖啡" value={brief.brand} onChange={(e) => field('brand', e.target.value)} /></label>
      <label><span>这次推广什么</span><input placeholder="例如：桂花拿铁" value={brief.product} onChange={(e) => field('product', e.target.value)} /></label>
      <label><span>最希望被记住的卖点</span><input placeholder="例如：低甜、真桂花蜜" value={brief.sellingPoint} onChange={(e) => field('sellingPoint', e.target.value)} /></label>
      <label><span>目标顾客</span><input placeholder="例如：附近上班族" value={brief.audience} onChange={(e) => field('audience', e.target.value)} /></label>
      <label><span>价格或活动</span><input placeholder="例如：新品价 ¥19.9" value={brief.price} onChange={(e) => field('price', e.target.value)} /></label>
      <label><span>看完希望顾客做什么</span><input placeholder="例如：本周到店尝鲜" value={brief.cta} onChange={(e) => field('cta', e.target.value)} /></label>
      </div>
      </div>
    </details>
  </section>
}

function ConceptStep({ brief, concepts, selected, onSelect, onRefresh }: {
  brief: Brief; concepts: Concept[]; selected: Concept; onSelect: (concept: Concept) => void; onRefresh: () => void
}) {
  return <section className="concept-stage">
    <div className="concept-heading-row">
      <StepHeading kicker="创意决策" title={`为“${brief.product}”选择一条传播路径`} copy="三套提案表达的是不同商业策略，不只是不同画风。先决定顾客为什么愿意看，再决定画面怎么拍。" />
      <button className="refresh-concepts" onClick={onRefresh}><RefreshCcw size={14} />按当前信息更新</button>
    </div>

    <div className="brief-ribbon">
      <span><Target size={14} />本次目标</span>
      <strong>{brief.goal}</strong>
      <small>{brief.audience || '目标顾客待补充'}</small>
    </div>

    <div className="concept-list">
      {concepts.map((concept) => {
        const active = selected.id === concept.id
        return <button key={concept.id} className={`concept-card concept-strategy-${concept.id} ${active ? 'selected' : ''}`} onClick={() => onSelect(concept)} aria-pressed={active}>
          <div className="concept-card-top"><span className="strategy-label">{concept.strategy}</span><span className="radio-mark">{active && <Check size={15} />}</span></div>
          <div className="concept-body"><h2>{concept.title}</h2><blockquote>“{concept.hook}”</blockquote><p>{concept.description}</p></div>
          <div className="concept-outcome"><Target size={14} /><span><small>主要作用</small><strong>{concept.objective}</strong></span></div>
          <div className="concept-evidence"><ScanSearch size={14} /><span><small>需要证明</small><strong>{concept.evidence}</strong></span></div>
          <div className="concept-tags"><span>{concept.platform}</span><span>{concept.duration} 秒</span><span>约 ¥{concept.cost}</span></div>
          <div className="concept-risk"><ShieldAlert size={13} /><span>{concept.risk}</span></div>
        </button>
      })}
    </div>

    <article className={`concept-decision concept-strategy-${selected.id}`}>
      <div className="decision-summary">
        <span>当前选择</span><h3>{selected.strategy}</h3><p>{selected.mood}</p>
      </div>
      <div className="story-beats">
        {selected.beats.map((beat, index) => <div key={beat}><span>{index + 1}</span><small>{['抓住注意', '给出证据', '推动行动'][index]}</small><strong>{beat}</strong></div>)}
      </div>
      <div className="asset-needs"><span>拍摄前准备</span><div>{selected.assets.map((asset) => <em key={asset}>{asset}</em>)}</div></div>
    </article>
  </section>
}

function StoryboardStep({ shots, updateShot, removeShot, addShot, totalDuration, plannerProvider }: {
  shots: Shot[]; updateShot: (id: string, patch: Partial<Shot>) => void; removeShot: (id: string) => void; addShot: () => void; totalDuration: number; plannerProvider: string
}) {
  const covered = shots.filter((shot) => shot.evidence && shot.evidence !== '待指定').length
  const highRisk = shots.filter((shot) => shot.riskLevel === '高').length
  const readyAssets = shots.filter((shot) => !shot.source.startsWith('待')).length
  const cost = estimateProductionCost(totalDuration)

  return <section className="storyboard-stage">
    <StepHeading kicker="可审核分镜" title="每一镜，都要有拍它的理由。" copy={`当前 ${shots.length} 个镜头，共 ${totalDuration} 秒。先核对卖点、素材和风险，再确认生成预算。`} />
    <div className="draft-origin"><Sparkles size={14} /><span><strong>{plannerProvider === 'mock-fallback' ? '安全回退方案' : 'AI 导演策划'}</strong>{plannerProvider === 'mock-fallback' ? '智能策划暂时不可用，已自动切换为规则方案，避免任务中断。' : 'AI 导演已理解经营目标并生成分镜，所有字段仍可审核与修改。'}</span></div>
    <div className="evidence-dashboard">
      <div><FileCheck2 size={16} /><span><small>卖点覆盖</small><strong>{covered} / {shots.length} 镜有依据</strong></span></div>
      <div><Link2 size={16} /><span><small>素材就绪</small><strong>{readyAssets} / {shots.length} 镜已绑定</strong></span></div>
      <div className={highRisk ? 'warning' : ''}><ShieldAlert size={16} /><span><small>生成风险</small><strong>{highRisk ? `${highRisk} 镜需补素材` : '没有高风险镜头'}</strong></span></div>
      <div><CircleDollarSign size={16} /><span><small>路线预算</small><strong>约 ¥{cost.toFixed(2)}</strong></span></div>
    </div>
    <div className="filmstrip">
      {shots.map((shot) => <article className="shot-card" key={shot.id}>
        <div className="shot-frame"><span>{String(shot.order).padStart(2, '0')}</span><div className="mock-frame"><div className="frame-light" /><Play size={20} /><em>{shot.generationMethod}</em></div><button aria-label="更多镜头操作"><MoreHorizontal size={18} /></button></div>
        <div className="shot-editor">
          <div className="shot-title-row"><input value={shot.title} onChange={(e) => updateShot(shot.id, { title: e.target.value })} /><label><input type="number" min="2" max="8" value={shot.duration} onChange={(e) => updateShot(shot.id, { duration: Number(e.target.value) })} />秒</label></div>
          <div className="shot-proof-line"><div><Target size={13} /><span><small>本镜任务</small><strong>{shot.purpose}</strong></span></div><div><ScanSearch size={13} /><span><small>表达证据</small><strong>{shot.evidence}</strong></span></div></div>
          <div className="shot-copy-grid">
            <label><span>画面</span><textarea rows={2} value={shot.scene} onChange={(e) => updateShot(shot.id, { scene: e.target.value })} /></label>
            <label><span>镜头</span><input value={shot.camera} onChange={(e) => updateShot(shot.id, { camera: e.target.value })} /></label>
            <label><span>画面备注</span><input value={shot.overlay} placeholder="仅供策划参考，暂不合成到画面" onChange={(e) => updateShot(shot.id, { overlay: e.target.value })} /></label>
          </div>
          <div className="production-route">
            <label><span><Link2 size={12} />依据素材</span><input value={shot.source} onChange={(e) => updateShot(shot.id, { source: e.target.value })} /></label>
            <label><span><Route size={12} />生成路线</span><select value={shot.generationMethod} onChange={(e) => updateShot(shot.id, { generationMethod: e.target.value as GenerationMethod })}><option>文生视频</option><option>图生视频</option><option>真实素材运镜</option><option>确定性合成</option></select></label>
            <div className={`risk-cell risk-${shot.riskLevel}`}><span>风险 {shot.riskLevel}</span><p>{shot.riskNote}</p></div>
          </div>
          <div className="shot-actions"><span>{shot.generationMethod} · {totalDuration} 秒动态画面</span><button onClick={() => removeShot(shot.id)}><Trash2 size={14} />删除</button></div>
        </div>
      </article>)}
      <button className="add-shot" onClick={addShot}><Plus size={20} />增加一个镜头</button>
    </div>
  </section>
}

function GenerateStep({ brief, shots, updateShot, removeShot, addShot, retryShot, completion, concept, onEditConcept, onEditStoryboard, backendConnected, plannerProvider, plannerRationale, videoTask, videoError, audioPlan, setAudioPlan, shotVoiceovers, setShotVoiceovers, audioTask, shotAudioTasks, audioBusy, generateVoiceover, mixing, mixVoiceover, mixedVideoUrl, soundTemplates, selectedSoundId, setSelectedSoundId }: {
  brief: Brief; shots: Shot[]; updateShot: (id: string, patch: Partial<Shot>) => void; removeShot: (id: string) => void; addShot: () => void;
  retryShot: (id: string) => void; completion: number; concept: Concept;
  onEditConcept: () => void; onEditStoryboard: () => void; backendConnected: boolean; plannerProvider: string;
  plannerRationale: string; videoTask: VideoTaskResponse | null; videoError: string;
  audioPlan: AudioPlan; setAudioPlan: (value: AudioPlan) => void; audioTask: AudioTaskResponse | null; shotAudioTasks: Record<string, AudioTaskResponse>; audioBusy: boolean;
  shotVoiceovers: Record<string, string>; setShotVoiceovers: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  generateVoiceover: () => void; mixing: boolean; mixVoiceover: (musicVolume?: number) => void; mixedVideoUrl: string;
  soundTemplates: SoundTemplate[]; selectedSoundId: string; setSelectedSoundId: (value: string) => void
}) {
  const pending = ['submitted', 'queued', 'processing'].includes(videoTask?.status || '')
  const [approvedShots, setApprovedShots] = useState<string[]>([])
  const reviewShot = (id: string) => setApprovedShots((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const redoShot = (id: string) => { setApprovedShots((current) => current.filter((item) => item !== id)); retryShot(id) }
  const agentSteps = [
    { label: '理解商品', complete: true },
    { label: '确定传播策略', complete: true },
    { label: '规划镜头', complete: true },
    { label: '生成画面', complete: completion === shots.length, running: pending },
    { label: '匹配声音', complete: Boolean(audioTask), running: audioBusy },
    { label: '合成成片', complete: Boolean(mixedVideoUrl), running: mixing },
  ]
  return <section>
    <StepHeading kicker="导演 Agent" title={videoTask?.status === 'succeeded' ? '真实视频已经生成。' : videoTask ? '你可以先离开，视频正在制作。' : '方案已就绪，确认预算后开始生成。'} copy="AI 导演已完成策略选择、分镜规划与生成任务编排；确认预算后开始制作真实视频。" />
    <div className="agent-plan">
      <div className="agent-plan-head"><span><Sparkles size={15} />本次自动决策</span><small>可解释、可修改</small></div>
      <div className="agent-plan-grid">
        <div><small>传播策略</small><strong>{concept.strategy}</strong><button onClick={onEditConcept}>调整</button></div>
        <div><small>分镜方案</small><strong>{shots.length} 镜 · {shots.reduce((sum, shot) => sum + shot.duration, 0)} 秒</strong><button onClick={onEditStoryboard}>展开</button></div>
        <div><small>工具编排</small><strong>{Math.min(15, shots.reduce((sum, shot) => sum + shot.duration, 0))} 秒生成 → {Math.max(0, shots.reduce((sum, shot) => sum + shot.duration, 0) - 15)} 秒转化收尾</strong><span>自动路由</span></div>
      </div>
      <div className="director-rationale">
        <div className="rationale-title"><ScanSearch size={15} /><span><small>AI 导演决策依据</small><strong>{plannerRationale || '正在整理导演判断'}</strong></span></div>
        <div className="rationale-factors">
          <span><small>经营目标</small>{brief.goal || '待补充'}</span>
          <span><small>目标顾客</small>{brief.audience || '未指定，采用通用受众'}</span>
          <span><small>核心证据</small>{brief.sellingPoint || '以商品与使用场景为主要证据'}</span>
          <span><small>转化约束</small>{[brief.price, brief.cta].filter(Boolean).join('；') || '暂不使用价格与促销信息'}</span>
        </div>
      </div>
    </div>
    <div className="preflight-card">
      <div className="preflight-title"><FileCheck2 size={15} /><span><strong>生成前只确认这四项</strong><small>确认后才会产生视频生成费用</small></span></div>
      <div className="preflight-grid"><span><small>视频目标</small>{brief.goal || '待补充'}</span><span><small>核心卖点</small>{brief.sellingPoint || '以真实商品为核心'}</span><span><small>预计时长</small>{shots.reduce((sum, shot) => sum + shot.duration, 0)} 秒</span><span><small>预计费用</small>约 ¥{(Math.min(15, Math.max(4, shots.reduce((sum, shot) => sum + shot.duration, 0))) * .18).toFixed(2)}</span></div>
    </div>
    <div className="agent-trace agent-trace-six" aria-label="Agent执行过程">
      {agentSteps.map((step) => <span key={step.label} className={step.complete ? 'done' : step.running ? 'running' : ''}>{step.complete ? <Check size={13} /> : step.running ? <LoaderCircle className="spin" size={13} /> : <Clock3 size={13} />}{step.label}</span>)}
    </div>
    <div className="generation-summary"><div><strong>{completion}/{shots.length}</strong><span>镜头完成</span></div><div className="overall-progress"><span style={{ width: `${shots.length ? completion / shots.length * 100 : 0}%` }} /></div><small>{backendConnected ? `${plannerProvider === 'mock-fallback' ? '规则回退' : 'AI 导演策划'} · 480P 生成服务已连接` : '本地演示 · 不产生费用'}</small></div>
    {videoError && <div className="video-task-error"><ShieldAlert size={16} /><span><strong>生成未完成</strong>{videoError}</span></div>}
    <details className="inline-storyboard">
      <summary><span><Film size={15} />完整分镜 · {shots.length} 镜</span><small>展开后可直接修改，生成 Prompt 会使用最新内容</small><ChevronDown size={15} /></summary>
      <div className="inline-shot-list">
        {shots.map((shot) => <article className="inline-shot" key={shot.id}>
          <div className="inline-shot-index"><span>{String(shot.order).padStart(2, '0')}</span><em>{shot.riskLevel}风险</em></div>
          <div className="inline-shot-fields">
            <div className="inline-shot-heading"><input value={shot.title} onChange={(event) => updateShot(shot.id, { title: event.target.value })} /><label><input type="number" min="2" max="15" value={shot.duration} onChange={(event) => updateShot(shot.id, { duration: Number(event.target.value) })} />秒</label></div>
            <div className="inline-shot-why"><span><small>本镜任务</small><strong>{shot.purpose}</strong></span><span><small>表达证据</small><strong>{shot.evidence}</strong></span></div>
            <label><span>画面描述</span><textarea rows={2} value={shot.scene} onChange={(event) => updateShot(shot.id, { scene: event.target.value })} /></label>
            <div className="inline-shot-grid">
              <label><span>镜头运动</span><input value={shot.camera} onChange={(event) => updateShot(shot.id, { camera: event.target.value })} /></label>
              <label><span>画面备注</span><input value={shot.overlay} placeholder="仅供策划参考，暂不合成到画面" onChange={(event) => updateShot(shot.id, { overlay: event.target.value })} /></label>
              <label><span>依据素材</span><input value={shot.source} onChange={(event) => updateShot(shot.id, { source: event.target.value })} /></label>
              <label><span>生成方式</span><select value={shot.generationMethod} onChange={(event) => updateShot(shot.id, { generationMethod: event.target.value as GenerationMethod })}><option>文生视频</option><option>图生视频</option><option>真实素材运镜</option><option>确定性合成</option></select></label>
            </div>
            <div className="inline-shot-foot"><span>{shot.riskNote}</span><button onClick={() => removeShot(shot.id)}><Trash2 size={13} />删除</button></div>
          </div>
        </article>)}
        <button className="inline-add-shot" onClick={addShot}><Plus size={15} />补充一个镜头</button>
      </div>
    </details>
    <div className="job-list">
      {shots.map((shot, index) => {
        const startAt = shots.slice(0, index).reduce((sum, item) => sum + item.duration, 0)
        const previewAt = Math.min(14.5, startAt * 15 / Math.max(1, shots.reduce((sum, item) => sum + item.duration, 0)))
        return <article key={shot.id} className="job-row">
        {videoTask?.video_url && shot.status === 'review'
          ? <ShotClipPreview src={videoTask.video_url} start={previewAt} end={Math.min(15, previewAt + shot.duration * 15 / Math.max(1, shots.reduce((sum, item) => sum + item.duration, 0)))} duration={shot.duration} label={shot.title} order={shot.order} />
          : <div className="job-thumbnail"><span>{shot.order}</span><Film size={18} /></div>}
        <div className="job-copy"><strong>{shot.title}</strong><span>{shot.duration} 秒 · {shot.camera}</span><div className="shot-progress"><span style={{ width: `${shot.progress}%` }} /></div></div>
        <div className={`job-status ${shot.status}`}>
          {approvedShots.includes(shot.id) ? <><Check size={15} />已通过</> : shot.status === 'review' ? <><Check size={15} />待复核</> : shot.status === 'generating' ? <><LoaderCircle className="spin" size={15} />生成中</> : shot.status === 'ready' ? '等待确认' : shot.status === 'retry' ? '需要重试' : '排队中'}
        </div>
        <div className="job-actions">
          <span className="version-chip">v{shot.retryCount + 1}</span>
          <button className={`approve-shot ${approvedShots.includes(shot.id) ? 'approved' : ''}`} disabled={shot.status !== 'review'} onClick={() => reviewShot(shot.id)}><Check size={14} />{approvedShots.includes(shot.id) ? '取消通过' : '通过'}</button>
          <button className="retry-button" disabled={shot.status !== 'review'} onClick={() => redoShot(shot.id)}><RefreshCw size={14} />重做本镜 · +¥{estimateShotCost(shot).toFixed(2)}</button>
        </div>
      </article>})}
    </div>
  </section>
}

function SoundStep(props: React.ComponentProps<typeof SoundDirector>) {
  return <section className="sound-stage">
    <StepHeading kicker="声音包装" title="镜头确认后，再完成声音。" copy="逐镜调整旁白，试听完整时间线，并选择背景音乐；声音确认后再合成为最终成片。" />
    <SoundDirector {...props} />
  </section>
}

function ShotClipPreview({ src, start, end, duration, label, order }: { src: string; start: number; end: number; duration: number; label: string; order: number }) {
  const modalVideoRef = useRef<HTMLVideoElement | null>(null)
  const [open, setOpen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const sourceSpan = Math.max(0.1, end - start)
  const clipDuration = Math.max(0.1, duration)
  const previewRate = sourceSpan / clipDuration
  const formatClipTime = (seconds: number) => `0:${String(Math.max(0, Math.floor(seconds))).padStart(2, '0')}`
  const toggleClip = () => {
    const video = modalVideoRef.current
    if (!video) return
    if (!video.paused) { video.pause(); setPlaying(false); return }
    if (video.currentTime < start || video.currentTime >= end) video.currentTime = start
    video.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
  }
  return <>
    <div className="job-thumbnail shot-preview-control">
      <span>{order}</span>
      <video src={`${src}#t=${start.toFixed(2)}`} muted playsInline preload="metadata" />
      <button type="button" onClick={() => setOpen(true)} aria-label={`放大试看${label}`} title="放大试看本镜头"><Play size={15} fill="currentColor" /></button>
    </div>
    {open && <div className="shot-preview-modal" role="dialog" aria-modal="true" aria-label={`${label}镜头预览`} onClick={() => { setOpen(false); setPlaying(false) }}>
      <div className="shot-preview-stage" onClick={(event) => event.stopPropagation()}>
        <div className="shot-preview-head"><span><Film size={15} />{String(order).padStart(2, '0')} · {label}</span><small>本镜 {clipDuration.toFixed(1)} 秒</small><button type="button" onClick={() => { setOpen(false); setPlaying(false) }} aria-label="关闭预览"><X size={18} /></button></div>
        <div className="shot-preview-player" onClick={toggleClip}>
          <video ref={modalVideoRef} src={src} playsInline preload="auto" onLoadedMetadata={(event) => { event.currentTarget.currentTime = start; event.currentTarget.playbackRate = previewRate; setElapsed(0); event.currentTarget.play().then(() => setPlaying(true)).catch(() => setPlaying(false)) }} onTimeUpdate={(event) => {
            const relative = Math.max(0, Math.min(clipDuration, (event.currentTarget.currentTime - start) / previewRate))
            setElapsed(relative)
            if (event.currentTarget.currentTime >= end) { event.currentTarget.pause(); event.currentTarget.currentTime = start; setElapsed(0); setPlaying(false) }
          }} onPause={() => setPlaying(false)} />
          {!playing && <button type="button" className="shot-preview-play" aria-label="播放当前分镜"><Play size={28} fill="currentColor" /></button>}
        </div>
        <div className="shot-preview-controls"><button type="button" onClick={toggleClip}>{playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</button><strong>{formatClipTime(elapsed)} / {formatClipTime(clipDuration)}</strong><input aria-label="分镜播放进度" type="range" min="0" max={clipDuration} step="0.05" value={elapsed} onChange={(event) => { const next = Number(event.target.value); setElapsed(next); if (modalVideoRef.current) modalVideoRef.current.currentTime = start + next * previewRate }} /></div>
        <p>这里只播放当前分镜；关闭后可选择“重做本镜”。</p>
      </div>
    </div>}
  </>
}

function SoundDirector({ brief, shots, audioPlan, setAudioPlan, shotVoiceovers, setShotVoiceovers, audioTask, shotAudioTasks, audioBusy, generateVoiceover, mixing, mixVoiceover, mixedVideoUrl, soundTemplates, selectedSoundId, setSelectedSoundId }: {
  brief: Brief; shots: Shot[]; audioPlan: AudioPlan; setAudioPlan: (value: AudioPlan) => void;
  shotVoiceovers: Record<string, string>; setShotVoiceovers: React.Dispatch<React.SetStateAction<Record<string, string>>>; audioTask: AudioTaskResponse | null; shotAudioTasks: Record<string, AudioTaskResponse>; audioBusy: boolean;
  generateVoiceover: () => void; mixing: boolean; mixVoiceover: (musicVolume?: number) => void; mixedVideoUrl: string;
  soundTemplates: SoundTemplate[]; selectedSoundId: string; setSelectedSoundId: (value: string) => void
}) {
  const [playingSoundId, setPlayingSoundId] = useState('')
  const [voicePlaying, setVoicePlaying] = useState(false)
  const [playingVoiceId, setPlayingVoiceId] = useState('')
  const [timelineElapsed, setTimelineElapsed] = useState(0)
  const [musicVolume, setMusicVolume] = useState(20)
  const voicePlayers = useRef<Record<string, HTMLAudioElement | null>>({})
  const timelineTimers = useRef<number[]>([])
  const timelineInterval = useRef<number | null>(null)
  const timelineStartedAt = useRef(0)
  const timelineDuration = shots.reduce((sum, shot) => sum + shot.duration, 0)
  const narrationText = shots.map((shot) => shotVoiceovers[shot.id]?.trim()).filter(Boolean).join(' ')
  const stopAllVoices = () => {
    Object.values(voicePlayers.current).forEach((player) => { if (player) { player.pause(); player.currentTime = 0 } })
    timelineTimers.current.forEach(window.clearTimeout)
    timelineTimers.current = []
    if (timelineInterval.current !== null) window.clearInterval(timelineInterval.current)
    timelineInterval.current = null
    setVoicePlaying(false)
    setPlayingVoiceId('')
    setTimelineElapsed(0)
  }
  const toggleMusic = (template: SoundTemplate) => {
    const players = Array.from(document.querySelectorAll<HTMLAudioElement>('.music-template-list audio'))
    const player = document.getElementById(`music-${template.id}`) as HTMLAudioElement | null
    if (!player) return
    if (playingSoundId === template.id && !player.paused) {
      player.pause()
      setPlayingSoundId('')
      return
    }
    players.forEach((item) => { if (item !== player) { item.pause(); item.currentTime = 0 } })
    setSelectedSoundId(template.id)
    player.play().then(() => setPlayingSoundId(template.id)).catch(() => setPlayingSoundId(''))
  }
  const toggleShotVoice = (shotId: string) => {
    const player = voicePlayers.current[shotId]
    const shot = shots.find((item) => item.id === shotId)
    const task = shotAudioTasks[shotId]
    if (!player) return
    if (playingVoiceId === shotId && !player.paused) { player.pause(); setPlayingVoiceId(''); return }
    stopAllVoices()
    if (shot && task) player.playbackRate = Math.max(1, task.duration_ms / 1000 / voiceBudgetForShot(shot))
    player.play().then(() => setPlayingVoiceId(shotId)).catch(() => setPlayingVoiceId(''))
  }
  const toggleTimelineVoice = () => {
    if (voicePlaying) { stopAllVoices(); return }
    stopAllVoices()
    setVoicePlaying(true)
    timelineStartedAt.current = performance.now()
    let cursor = 0
    shots.forEach((shot) => {
      const player = voicePlayers.current[shot.id]
      if (player && shotAudioTasks[shot.id]) {
        timelineTimers.current.push(window.setTimeout(() => {
          player.currentTime = 0
          player.playbackRate = Math.max(1, shotAudioTasks[shot.id].duration_ms / 1000 / voiceBudgetForShot(shot))
          player.play().catch(() => undefined)
        }, cursor * 1000))
        timelineTimers.current.push(window.setTimeout(() => { player.pause(); player.currentTime = 0 }, (cursor + shot.duration) * 1000))
      }
      cursor += shot.duration
    })
    timelineInterval.current = window.setInterval(() => {
      const elapsed = Math.min(timelineDuration, (performance.now() - timelineStartedAt.current) / 1000)
      setTimelineElapsed(elapsed)
      if (elapsed >= timelineDuration) stopAllVoices()
    }, 100)
  }
  useEffect(() => () => stopAllVoices(), [])
  return <section className="sound-plan" id="sound-director" tabIndex={-1}>
    <div className="sound-plan-head"><span><Layers3 size={15} />分镜声音与包装</span><small>逐镜编辑 · 按时间线写入成片</small></div>
    <div className="shot-audio-list">
      {shots.map((shot, index) => {
        const start = shots.slice(0, index).reduce((sum, item) => sum + item.duration, 0)
        const task = shotAudioTasks[shot.id]
        const voiceBudget = voiceBudgetForShot(shot)
        return <article className="shot-audio-row" key={shot.id}>
          <span className="shot-audio-time">{String(shot.order).padStart(2, '0')}<small>{start}–{start + shot.duration}s</small></span>
          <label><span>{shot.title} · 旁白</span><input value={shotVoiceovers[shot.id] || ''} placeholder="本镜头不需要旁白" onChange={(event) => setShotVoiceovers((current) => ({ ...current, [shot.id]: event.target.value }))} /></label>
          <div className="shot-voice-action"><span>{task ? `原声 ${(task.duration_ms / 1000).toFixed(1)}s · 成片 ≤${voiceBudget.toFixed(1)}s` : `时长预算 ≤${voiceBudget.toFixed(1)}s`}</span><button type="button" disabled={!task} onClick={() => toggleShotVoice(shot.id)}>{playingVoiceId === shot.id ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}{playingVoiceId === shot.id ? '暂停' : '试听本镜'}</button>{task && <audio ref={(element) => { voicePlayers.current[shot.id] = element }} src={task.audio_url} preload="metadata" onEnded={() => setPlayingVoiceId('')} />}</div>
        </article>
      })}
    </div>
    <div className="sound-plan-grid">
      <label><span>声音风格</span><input value={audioPlan.voiceStyle} onChange={(event) => setAudioPlan({ ...audioPlan, voiceStyle: event.target.value })} /></label>
      <label><span>音乐氛围</span><input value={audioPlan.bgmMood} onChange={(event) => setAudioPlan({ ...audioPlan, bgmMood: event.target.value })} /></label>
      <label className="sound-effects-field"><span>环境音建议</span><input value={audioPlan.soundEffects.join('、')} onChange={(event) => setAudioPlan({ ...audioPlan, soundEffects: event.target.value.split(/[、,，]/).map((item) => item.trim()).filter(Boolean) })} /></label>
    </div>
    {soundTemplates.length > 0 && <div className="music-templates">
      <div className="music-templates-title"><span>原创背景音乐</span><small>已按“{audioPlan.bgmMood}”自动匹配，可试听和暂停</small></div>
      <div className="music-template-list">{soundTemplates.map((template, index) => <button type="button" className={selectedSoundId === template.id ? 'selected' : ''} key={template.id} onClick={() => toggleMusic(template)}>
        <span className="music-wave" aria-hidden="true">{playingSoundId === template.id ? <Pause size={13} /> : [3, 7, 5, 9, 4, 8].map((height, bar) => <i key={bar} style={{ height: `${height + index}px` }} />)}</span>
        <span><strong>{template.name}</strong><small>{template.description}</small></span>
        <em>{playingSoundId === template.id ? '暂停' : selectedSoundId === template.id ? '已选 · 播放' : '试听'}</em>
        <audio id={`music-${template.id}`} src={template.preview_url} preload="none" onEnded={() => setPlayingSoundId('')} />
      </button>)}</div>
      <div className="music-mix-control"><span>背景音乐音量</span><input aria-label="背景音乐音量" type="range" min="0" max="50" value={musicVolume} onChange={(event) => setMusicVolume(Number(event.target.value))} /><strong>{musicVolume === 0 ? '关闭' : `${musicVolume}%`}</strong></div>
    </div>}
    <div className="sound-plan-actions">
      <div><strong>智能分镜旁白</strong><span>{shots.filter((shot) => shotVoiceovers[shot.id]?.trim()).length} 个镜头有旁白 · 预计约 ¥{(narrationText.length * .00006 * 7.2).toFixed(3)}</span></div>
      <button onClick={generateVoiceover} disabled={!narrationText || audioBusy}>{audioBusy ? <><LoaderCircle className="spin" size={14} />生成旁白中</> : <><Sparkles size={14} />生成分镜旁白</>}</button>
    </div>
    {audioTask?.audio_url && <div className="audio-result custom-audio-result"><div><span>连续试听全部旁白</span><small>{Object.keys(shotAudioTasks).length} 段 · 按 {timelineDuration} 秒镜头时间线播放</small></div><div className="voice-preview"><button type="button" onClick={toggleTimelineVoice}>{voicePlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}{voicePlaying ? '暂停全部' : '连续试听'}</button><span><i style={{ width: `${timelineDuration ? timelineElapsed / timelineDuration * 100 : 0}%` }} /></span></div><button onClick={() => mixVoiceover(musicVolume / 100)} disabled={mixing || Boolean(mixedVideoUrl)}>{mixedVideoUrl ? <><Check size={14} />成片包装完成</> : mixing ? <><LoaderCircle className="spin" size={14} />包装成片中</> : <><Layers3 size={14} />按分镜包装成片</>}</button></div>}
    <div className="auto-packaging"><span><Check size={13} />逐镜旁白</span><span><Check size={13} />镜头起点对齐</span><span><Check size={13} />超时自动截断</span><span><Check size={13} />背景音乐闪避</span></div>
    <p className="sound-roadmap">当前版本暂不添加字幕与画面文案；每段旁白会在对应镜头切换后开始，并在镜头结束时停止。</p>
  </section>
}

function ExportStep({ brief, shots, totalDuration, notify, videoSettings, videoUrl }: { brief: Brief; shots: Shot[]; totalDuration: number; notify: (message: string) => void; videoSettings: VideoSettings; videoUrl: string }) {
  const [playing, setPlaying] = useState(false)
  const publishTitle = `${brief.product || '新品'}｜${brief.sellingPoint || '值得认真看见的好物'}`
  const publishCopy = `${brief.brand ? `${brief.brand}带来` : ''}${brief.product || '本期新品'}，${brief.sellingPoint || '用真实细节呈现产品价值'}。${brief.price ? `${brief.price}，` : ''}${brief.cta || '欢迎了解详情。'}`
  const hashtags = `#${brief.product || '新品推荐'} #小店好物 #到店体验`
  const copyText = async (text: string, label: string) => {
    try { await navigator.clipboard.writeText(text); notify(`${label}已复制`) } catch { notify('浏览器未开放复制权限，请手动复制') }
  }
  return <section>
    <StepHeading kicker="成片预览" title="交付前，再看最后一遍。" copy="当前成片已完成逐镜旁白对齐与背景音乐混音，暂不叠加字幕和画面文案。" />
    <div className="export-layout">
      <div className={`phone-preview ${playing ? 'playing' : ''}`}>
        {videoUrl ? <video className="final-video" src={videoUrl} controls autoPlay={playing} playsInline /> : <div className="preview-scene"><div className="sun-disc" /><div className="cup"><span /></div><div className="preview-grain" /></div>}
        {!videoUrl && <div className="preview-copy"><small>{brief.brand}</small><strong>{brief.product}</strong><span>{brief.price}</span><p>{brief.cta}</p></div>}
        {!videoUrl && <button className="play-button" onClick={() => setPlaying(!playing)} aria-label={playing ? '暂停预览' : '播放预览'}>{playing ? <span className="pause-icon">Ⅱ</span> : <Play fill="currentColor" size={24} />}</button>}
        <div className="preview-timeline"><span className={playing ? 'animate' : ''} /></div>
      </div>
      <div className="export-panel">
        <div className="delivery-card"><span>输出规格</span><dl><div><dt>画幅</dt><dd>{videoSettings.aspectRatio}</dd></div><div><dt>时长</dt><dd>{totalDuration} 秒</dd></div><div><dt>分辨率</dt><dd>{videoSettings.resolution}</dd></div><div><dt>帧率</dt><dd>{videoSettings.frameRate} FPS</dd></div><div><dt>编码</dt><dd>{videoSettings.codec} · MP4</dd></div><div><dt>质量</dt><dd>{videoSettings.quality}</dd></div></dl><p className="delivery-note">视频生成、逐镜旁白、配乐和编码已自动完成。</p></div>
        <div className="checklist"><span>发布前检查</span>{['商品与品牌一致', '旁白与镜头对齐', '结尾无重复语音', '音乐版权已确认'].map((item) => <label key={item}><input type="checkbox" defaultChecked /><span><Check size={13} /></span>{item}</label>)}</div>
        <div className="publish-kit"><div className="publish-kit-head"><span>发布助手</span><small>按当前商品信息自动整理</small></div><label><span>视频标题</span><p>{publishTitle}</p><button onClick={() => copyText(publishTitle, '标题')}>复制</button></label><label><span>发布文案</span><p>{publishCopy}</p><button onClick={() => copyText(publishCopy, '文案')}>复制</button></label><label><span>话题标签</span><p>{hashtags}</p><button onClick={() => copyText(hashtags, '标签')}>复制</button></label></div>
        <div className="delivery-actions"><button onClick={() => notify('项目已保存，可稍后继续编辑')}><Save size={14} />保存项目</button><span><ShieldCheck size={14} />导出 MP4 不添加产品水印</span></div>
        <button className="wide-secondary" onClick={() => notify('已创建一个可修改的副本')}><Pencil size={15} />返回修改分镜</button>
      </div>
    </div>
  </section>
}

export default App
