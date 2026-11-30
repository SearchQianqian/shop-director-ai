# 04｜模型选型与价格测算

## 1. 选型结论

MVP 采用“一套导演模型 + 一个视频生成端点 + FFmpeg”。不同时接入多个视频模型，先证明体验闭环。

默认选择 Higgsfield 统一 API 下的 Wan 3.0，原因：

- 支持图生视频，适合复用商家真实素材；
- 公开页面显示支持 2–30 秒，既可逐镜头也可直接长视频；
- 单秒参考价处于可接受区间；
- 统一 API 便于后续切换其他模型。

所有价格均是 **2026-11-27 的公开页面快照**，正式调用前必须重新确认。

## 2. 候选模型快照

| 模型 | 时长 | 公开参考价格 | 产品角色 |
|---|---:|---:|---|
| MiniMax H3 Lite | 4–15s | $0.025/s | 低成本草稿 |
| Wan 3.0 | 2–30s | $0.038/s | MVP 默认 |
| Wan 3.0 Prime | 2–30s | $0.051/s | 更高质量备选 |
| Kling 3.0 | ≤15s | $0.071/s | 高质量短镜头 |
| Wan 2.7 | — | $0.075/s | 备选 |
| MAGI-2 | 4–30s | $0.080/s | 自回归长视频实验 |
| Seedance 2.0 | 4–15s | $0.080/s | 备选 |
| Seedance 2.5 | 4–30s | from $0.118/s | 高质量模式 |

来源：

- https://open.higgsfield.ai/explore/video
- https://open.higgsfield.ai/pricing?tab=videos
- https://open.higgsfield.ai/models/sand/magi-2/image-to-video/api-reference

## 3. 成本公式

单镜头：

```text
C_shot = price_per_second(model, mode, resolution) × output_seconds
```

整片：

```text
C_video = Σ C_shot + retry_cost + optional_audio_or_storage_cost
```

界面显示美元与人民币。人民币仅作估算：

```text
C_cny = C_usd × exchange_rate_snapshot
```

汇率、价格来源和抓取时间必须保存，不能静默修改历史账单。

## 4. 测算示例

Wan 3.0 生成 3 个镜头，时长分别为 4、5、4 秒：

```text
总生成时长 = 13s
预计费用 = 13 × $0.038 = $0.494
按 1 USD = 7.2 CNY 估算 ≈ ¥3.56
```

如果 5 秒镜头重试一次：

```text
新增费用 = 5 × $0.038 = $0.190
累计费用 = $0.684 ≈ ¥4.92
```

该例不含模型供应商可能收取的固定任务费、音频、存储或税费，实际以 API 账单为准。

## 5. 成本产品设计

用户会看到四个阶段的费用：

1. **Estimated**：分镜确认时的预计值；
2. **Committed**：任务提交后不可避免的费用；
3. **Actual**：供应商返回的实际费用；
4. **Retry Increment**：重试前单独确认的增量。

保护规则：

- 项目预算上限；
- 超预算禁止自动提交；
- 最多一次自动重试；
- 相同成功结果缓存；
- 失败任务是否计费按供应商规则记录；
- 价格配置与业务逻辑分离。

## 6. 为什么默认分镜生成

Wan 3.0 虽能直接生成 30 秒，但长视频一处失败可能导致整段重做。分镜方案的优势是可编辑、可局部重试、能混合真实素材、能精确控制文字，通常能降低“每支可用视频”的实际成本。

同时保留“快速模式”：一次生成 15–30 秒，供用户比较速度、成本和可控性。

## 7. 开源与本地部署判断

- 官方 Wan 3.0 GitHub：https://github.com/AlibabaCloud-Official/Wan3.0
- 截至方案制定时，该仓库主要是说明信息，尚不能视作完整可本地运行的权重与推理实现。
- Wan 官方组织：https://github.com/Wan-Video（可关注 Wan2.1/Wan2.2 等开放版本）。

用户设备为 Mac，本地训练/推理视频模型不适合作为挑战赛主路径；临时云 GPU 还会增加环境配置和稳定性风险。API 是本阶段更合理的产品决策。

