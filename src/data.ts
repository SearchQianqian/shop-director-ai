import type { Brief, Concept, Shot } from './types'

export const initialBrief: Brief = {
  brand: '',
  product: '',
  goal: '',
  audience: '',
  sellingPoint: '',
  price: '',
  cta: '',
  style: '',
}

export const demoBrief: Brief = {
  brand: '转角咖啡',
  product: '桂花拿铁',
  goal: '做一支秋日新品视频，吸引附近上班族本周到店尝鲜。',
  audience: '门店周边 20–35 岁上班族',
  sellingPoint: '真桂花蜜、低甜、现磨咖啡',
  price: '新品价 ¥19.9',
  cta: '本周到店，出示视频享新品价',
  style: '真实探店 · 克制氛围感',
}

export const concepts: Concept[] = [
  {
    id: 'pause',
    title: '午后十五秒小逃离',
    hook: '把工作日的疲惫，切成一杯桂花香。',
    description: '从电脑屏幕的冷光切入门店暖光，用一杯咖啡完成情绪转场。',
    mood: '真实、温暖、轻叙事',
    duration: 18,
    cost: 4.25,
    risk: '人物动作建议保持简单',
  },
  {
    id: 'craft',
    title: '一杯秋天的制作现场',
    hook: '桂花蜜落下的三秒，就是秋天开始的地方。',
    description: '以制作过程为主线，突出原料、手作与咖啡细节。',
    mood: '微距、手作、食欲感',
    duration: 16,
    cost: 3.68,
    risk: '液体细节需要重点复核',
  },
  {
    id: 'offer',
    title: '附近上班族的限时暗号',
    hook: '下班前，把这杯十九块九留给自己。',
    description: '直接表达价格和到店权益，节奏更快，适合团购与门店引流。',
    mood: '直接、明快、促销型',
    duration: 15,
    cost: 3.42,
    risk: '价格文字需后期准确叠加',
  },
]

export const initialShots: Shot[] = [
  {
    id: 's1', order: 1, title: '工作暂停键', duration: 4,
    scene: '午后办公桌，屏幕冷光，手合上电脑。',
    camera: '中近景，固定机位后轻微推进', overlay: '给午后一个暂停键',
    status: 'ready', progress: 0, retryCount: 0,
  },
  {
    id: 's2', order: 2, title: '推门入秋', duration: 4,
    scene: '推开咖啡店门，暖光与木质空间出现。',
    camera: '第一人称跟随，慢速前移', overlay: '',
    status: 'ready', progress: 0, retryCount: 0,
  },
  {
    id: 's3', order: 3, title: '桂花落入咖啡', duration: 5,
    scene: '桂花蜜落入拿铁，奶泡与桂花细节清晰。',
    camera: '微距俯拍，慢动作', overlay: '真桂花蜜 · 低甜',
    status: 'ready', progress: 0, retryCount: 0,
  },
  {
    id: 's4', order: 4, title: '一口松弛', duration: 3,
    scene: '窗边端起桂花拿铁，秋日光线落在杯沿。',
    camera: '侧面近景，轻微环绕', overlay: '',
    status: 'ready', progress: 0, retryCount: 0,
  },
  {
    id: 's5', order: 5, title: '到店行动', duration: 3,
    scene: '真实商品静物与门店桌面，保留干净留白。',
    camera: '静态产品特写', overlay: '新品价 ¥19.9｜本周到店',
    status: 'ready', progress: 0, retryCount: 0,
  },
]
