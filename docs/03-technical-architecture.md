# 03｜技术架构与数据协议

## 1. 架构原则

MVP 优先验证用户闭环，不追求复杂的多 Agent 编排。底层模型可替换、成本可追踪、每一步可审计。

```mermaid
flowchart TB
  UI[Web UI] --> API[Application API]
  API --> ORCH[Workflow Orchestrator]
  ORCH --> LLM[Multimodal Director LLM]
  ORCH --> VP[Video Provider Adapter]
  ORCH --> FF[FFmpeg Composer]
  ORCH --> QC[Rule + Human Quality Check]
  API --> DB[(Project / Job / Cost DB)]
  API --> OSS[(Object Storage)]
  VP --> H[Higgsfield / Wan 3.0]
```

## 2. 模块职责

### Director LLM

- 从自然语言和图片提取结构化 Brief；
- 判断需要追问的信息；
- 生成创意卡片和 Storyboard JSON；
- 将镜头字段编译为视频 Prompt；
- 根据失败标签提出修复建议。

大模型不直接决定无限制执行；费用、重试次数、文件权限和导出均由应用层规则控制。

### Video Provider Adapter

统一接口：

```text
submit_generation(model, prompt, image_urls, duration, aspect_ratio)
get_status(job_id)
cancel(job_id)
estimate_cost(model, duration, options)
```

MVP 只实现一个 Provider，但业务层不直接依赖供应商字段。

### FFmpeg Composer

- 标准化分辨率、帧率和编码；
- 镜头裁切/拼接；
- 添加字幕、价格、Logo、CTA；
- 混音和响度控制；
- 输出最终 MP4。

## 3. 核心数据对象

### Project

```json
{
  "id": "project_001",
  "merchant": {"name": "Example Cafe", "industry": "food_beverage"},
  "goal": "推广桂花拿铁并吸引附近上班族到店",
  "audience": "周边20-35岁上班族",
  "cta": "本周到店尝鲜",
  "assets": [],
  "budget_limit_cny": 10,
  "status": "storyboard_review"
}
```

### Shot

```json
{
  "id": "shot_01",
  "order": 1,
  "duration_sec": 4,
  "visual_intent": "午后办公压力与咖啡店暖光对比",
  "camera": "medium shot, slow push-in",
  "subject_action": "顾客推门进入",
  "reference_assets": ["asset_01"],
  "generated_prompt": "...",
  "overlay_text": "给午后一个暂停键",
  "provider_job_id": null,
  "status": "approved",
  "retry_count": 0
}
```

### Cost Ledger

每次估价与调用均写入记录：模型、价格版本、时长、预计费用、已承诺费用、实际费用、是否重试、汇率和时间戳。这样既能对用户解释，也便于后续分析单位可用视频成本。

## 4. 工作流状态机

```text
DRAFT → BRIEF_CONFIRMED → CONCEPT_SELECTED → STORYBOARD_CONFIRMED
→ GENERATING → REVIEW → COMPOSING → COMPLETED
                             ↘ FAILED / PARTIAL_RETRY
```

状态转换由应用层控制，避免模型跳过预算或用户确认。

## 5. Agent 判断

当前方案不是简单 Prompt Chain，因为它可以根据状态做以下动态决策：

- 缺少关键信息时选择追问；
- 根据镜头任务选择生成参数；
- 检测失败后选择修改 Prompt 或请求用户确认重试；
- 调用视频、存储和合成工具。

但自主权被限制在工作流和预算内，因此更准确的称呼是“有限自主的创作 Agent / Agentic Workflow”。

## 6. 未来技术路线

1. 多模型路由：按成本、时长、动作复杂度和一致性要求选择模型；
2. 品牌记忆：存储品牌语气、颜色、禁用项和历史优质作品；
3. LoRA：品牌风格需求稳定且有足够授权数据后再训练，不作为 MVP 前置条件；
4. 3D + 实时渲染：高价值商品需要严格形体一致、多角度复用时使用；
5. 自回归长视频：评估 MAGI 类模型减少跨镜头断裂的能力；
6. 发布反馈闭环：接入播放、完播、点击/到店信号，反哺模板选择。

