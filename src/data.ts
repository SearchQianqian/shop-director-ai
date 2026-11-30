import type { Brief, Concept } from './types'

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

export const buildConcepts = (brief: Brief): Concept[] => {
  const product = brief.product || '这件商品'
  const audience = brief.audience || '目标顾客'
  const evidence = brief.sellingPoint || '核心商品卖点'
  const offer = brief.price || '本期活动'
  const action = brief.cta || '立即了解或到店体验'

  return [
    {
      id: 'emotion', strategy: '氛围种草', title: `让${product}成为一个想靠近的瞬间`,
      hook: `${audience}需要的，也许不是更多选择，而是一个刚好的停顿。`,
      description: `从顾客熟悉的生活状态切入，让${product}自然成为情绪转折，而不是直接叫卖。`,
      mood: brief.style || '真实、克制、轻叙事', objective: '先建立记忆与好感', platform: '抖音 / 小红书',
      evidence, assets: ['商品正面图', '真实使用场景', '门店或品牌环境'],
      beats: ['生活状态制造共鸣', `${product}进入画面并改变情绪`, `${action}，轻量收尾`],
      duration: 18, cost: 4.25, risk: '依赖场景氛围，商品露出不能太晚',
    },
    {
      id: 'proof', strategy: '卖点证明', title: `把${product}的好，拍出看得见的证据`,
      hook: `${evidence}，不只写在文案里，要让顾客亲眼看到。`,
      description: `用制作、材质和细节镜头证明核心卖点，减少空泛形容，强化商品可信度。`,
      mood: '微距、真实、细节驱动', objective: '建立信任并解释购买理由', platform: '商品页 / 信息流',
      evidence, assets: ['商品细节图', '原料或制作过程', '品牌包装与Logo'],
      beats: ['三秒提出商品差异', `用细节证明“${evidence}”`, `${offer}与行动指引准确叠加`],
      duration: 16, cost: 3.68, risk: '微距生成容易改变材质，需要真实素材约束',
    },
    {
      id: 'conversion', strategy: '到店转化', title: `把${offer}，变成今天行动的理由`,
      hook: `${audience}，今天可以用更直接的方式认识${product}。`,
      description: `更早展示商品、权益和行动路径，用快节奏信息结构推动到店或下单。`,
      mood: '清晰、明快、转化优先', objective: '缩短决策并推动立即行动', platform: '本地生活 / 团购页',
      evidence: `${evidence}；${offer}`, assets: ['商品主图', '价格或活动凭证', '门店位置或购买路径'],
      beats: [`首屏出现${product}与${offer}`, `快速说明${evidence}`, `${action}，明确结束`],
      duration: 15, cost: 3.42, risk: '价格和活动必须使用后期字幕，禁止模型直接生成',
    },
  ]
}
