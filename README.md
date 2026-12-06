# 小店导演 Shop Director AI

面向缺少专业拍摄与剪辑能力的小店商家，把一句模糊的营销想法转化为一支可编辑、可交付的 15–30 秒商品短视频。

> 当前阶段：前端已接入 FastAPI 后端骨架，能够真实创建项目、生成结构化分镜并轮询异步任务；导演和视频 Provider 当前为 Mock，不调用付费模型。

在线演示：<https://searchqianqian.github.io/shop-director-ai/>

线上 API：<https://shop-director-ai-api-qianqian.onrender.com>（Render 免费实例长时间无请求后会休眠，首次唤醒可能需要约 50 秒）

## 登录与 API 安全

公开评审测试账号：`test1.bytedance`，密码：`12345678`。该账号仅用于比赛演示，
不得复用于任何真实服务。登录令牌的签名密钥由 Render 在部署时单独生成，不写入仓库。

公开演示版只包含上述比赛测试账号，不包含真实业务账号或付费模型 API Key。未配置
`VITE_AUTH_API_URL` 时，网站只提供本地演示会话，无法消耗模型额度。
正式版本的服务端网关必须负责：校验唯一授权账号、签发短期登录令牌、
保存模型密钥，以及在每次生成前检查登录态、预算和频率限制。

服务端部署完成后，可参考 `.env.example` 配置前端网关地址。所有以
`VITE_` 开头的变量都会进入浏览器，严禁在其中填写密码或模型密钥。

## 已完成的交互骨架

- 商家 Brief 与真实素材上传（演示数据仅保存在浏览器内存）；
- 三套创意方向对比与选择；
- 五镜头分镜编辑、时长和费用联动；
- 异步生成状态模拟与单镜头重试入口；
- 9:16 成片预览、发布前检查与导出入口；
- 桌面端和移动端响应式布局；
- 全流程不调用付费模型、不产生 API 费用。

### 本地启动

需要 Node.js 20 或更高版本：

```bash
pnpm install
pnpm dev
```

后端使用 Python 3.11+：

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

前端开发服务器会把 `/api` 代理到 `http://127.0.0.1:8000`。也可以使用 Docker：

```bash
docker compose up --build api
```

接口文档启动后位于 <http://127.0.0.1:8000/docs>，健康检查位于
<http://127.0.0.1:8000/health>。

生产构建：

```bash
pnpm build
```

当前技术栈为 React、TypeScript、Vite、FastAPI、Pydantic 和原生 CSS。前端集中在 `src/`，后端位于 `backend/`。

### 当前后端接口

- `POST /api/projects`：创建项目并返回结构化导演方案；
- `GET /api/projects/{id}`：获取项目、Brief 与分镜；
- `POST /api/projects/{id}/plan`：重新规划；
- `POST /api/projects/{id}/assets`：登记素材元数据；
- `POST /api/projects/{id}/generate`：创建异步生成任务；
- `GET /api/jobs/{id}`：查询镜头级任务状态。

`backend/app/director.py` 是导演 Provider 的替换点；接入 GPT 后保持
`PlanResponse` 不变。视频 Provider 当前由内存任务模拟，后续替换为 Seedance
创建任务与 Webhook 回调。线上部署时在前端设置 `VITE_API_BASE_URL`，模型密钥只保存在后端环境变量中。

### Render 部署

仓库根目录的 `render.yaml` 定义了 FastAPI Web Service。Render 连接本仓库后可直接按 Blueprint 部署，健康检查为 `/health`，允许的线上前端来源为 GitHub Pages。部署完成后，将服务地址写入 GitHub Pages 构建环境中的 `VITE_API_BASE_URL` 即可连接真实后端。

### 单账号登录与 Qwen 导演

付费能力启用前，在 Render 中设置 `AUTH_REQUIRED=true`、`AUTH_EMAIL`、`AUTH_PASSWORD` 和随机的 `AUTH_TOKEN_SECRET`，并在前端构建环境设置 `VITE_AUTH_API_URL`。登录成功后，前端会在 API 请求中携带短期签名令牌；模型密钥始终只保存在 Render 环境变量中。

默认真实导演模型为 Groq 免费层托管的 Qwen 3.8 27B，通过 OpenAI 兼容接口和 Structured Outputs 生成符合 `PlanResponse` 的五镜头方案。设置 `GROQ_API_KEY`、`DIRECTOR_PROVIDER=groq` 和 `DIRECTOR_MODEL=qwen/qwen3.8-27b` 后启用；未配置、请求失败或免费额度受限时自动回退 Mock，不产生模型费用。应用会校验镜头数量并重新计算成本。原有 `DIRECTOR_PROVIDER=openai` 仍可选。

Qwen 调用采用非思考模式以控制延迟和 Token 消耗，失败时最多重试一次；日志仅记录模型、错误类型、状态码、尝试次数与耗时，不记录 Prompt、账号、令牌或模型密钥。素材提示词只允许引用实际存在的素材编号，未知素材必须标记为待上传。

## 产品主张

小店导演不是“再做一个文生视频输入框”，而是把商家的业务目标翻译成可执行的创作流程：

`商品素材与经营目标 → 必要澄清 → 创意方向 → 可编辑分镜 → 分镜生成 → 局部重试 → 确定性合成 → 成片导出`

产品采用“导演 + 摄影机 + 剪辑台”的轻量架构：

- **导演（多模态大模型）**：理解商品与经营目标，追问不超过 3 个关键问题，生成创意和结构化分镜，并诊断失败镜头。
- **摄影机（视频生成 API）**：MVP 仅接入一个真实模型端点，按镜头生成视频。
- **剪辑台（FFmpeg）**：负责拼接、字幕、Logo、价格、CTA 和音乐，避免生成模型直接绘制精确文字。

## MVP 范围

- 通用产品底座，首个深做场景为“新品宣传视频”；咖啡店仅作为演示案例，不把产品限制成咖啡工具。
- 上传 1–5 张真实商品/门店素材并输入一句营销目标。
- 输出 2–3 个创意方向，用户选择后生成 3–5 镜头的可编辑分镜。
- 按镜头真实调用视频模型，可单镜头重试，并展示进度与增量成本。
- 使用 FFmpeg 合成 15–30 秒视频并导出。

## 当前技术决策

- **默认视频模型**：Higgsfield API 上的 Wan 3.0（支持 2–30 秒，公开页参考价约 $0.038/秒；价格必须在调用前实时复核）。
- **设计原则**：代码中使用 Provider Adapter，业务逻辑不绑定具体供应商；价格进入配置和快照，不硬编码。
- **生成策略**：默认 3–5 个短镜头后拼接，便于编辑和降低失败重试成本；同时保留一次生成 15–30 秒的“快速模式”。
- **成本策略**：优先使用商家真实素材，只对关键动态镜头做生成；文字、价格与 Logo 后期确定性渲染。
- **产品边界**：这是带有限自主性的 AI 创作工作流。只有当系统能动态澄清、选工具、判断失败并有限重试时，才称为 Agent。

## 文档目录

1. [产品策略与用户问题](docs/01-product-strategy.md)
2. [MVP PRD 与交互流程](docs/02-mvp-prd.md)
3. [技术架构与数据协议](docs/03-technical-architecture.md)
4. [模型选型与价格测算](docs/04-model-pricing.md)
5. [评测、风险与合规](docs/05-evaluation-and-risks.md)
6. [挑战赛执行路线图](docs/06-roadmap.md)

## 成功标准

最终作品必须满足：

1. 是可运行、可交互的产品 Demo，而非纯 UI 原型；
2. 真实调用 AI 视频生成能力；
3. 至少生成并播放一支 15–30 秒成片；
4. 展示从需求理解、创意确认、分镜编辑到生成导出的完整闭环；
5. 能解释成本、失败处理、安全边界与后续规模化路径。

## 非目标

MVP 阶段不做本地大模型训练、视频 LoRA、3D 重建、专业时间线编辑器、自动投放、支付系统或多模型复杂路由。这些能力只有在核心闭环经用户验证后才进入路线图。

