from .schemas import BriefInput, PlanResponse, ShotPlan


RATES = {"文生视频": 0.26, "图生视频": 0.29, "真实素材运镜": 0.08, "确定性合成": 0.02}


def create_plan(brief: BriefInput, asset_count: int, provider: str = "mock") -> PlanResponse:
    product = brief.product or "商品"
    audience = brief.audience or "目标顾客"
    evidence = brief.selling_point or "核心卖点"
    action = brief.cta or "了解详情或到店体验"

    if brief.price or brief.cta:
        strategy_id, strategy_name = "conversion", "到店转化"
        rationale = "需求中包含价格或明确行动指引，优先缩短决策路径。"
    elif brief.selling_point:
        strategy_id, strategy_name = "proof", "卖点证明"
        rationale = "需求包含明确卖点，优先用细节与真实素材建立信任。"
    else:
        strategy_id, strategy_name = "emotion", "氛围种草"
        rationale = "当前信息更适合先建立场景和记忆，再自然露出商品。"

    def source(index: int, fallback: str) -> str:
        return f"已上传素材 {index + 1:02d}" if asset_count > index else f"待上传：{fallback}"

    shots = [
        ShotPlan(id="s1", order=1, title="建立场景", duration=4,
                 scene=f"从{audience}熟悉的生活情境切入，自然引出{product}。",
                 camera="中近景，固定机位后轻微推进", overlay="", purpose="用熟悉情境抓住目标顾客",
                 evidence=f"目标顾客：{audience}", source=source(2, "真实使用场景"),
                 generation_method="真实素材运镜" if asset_count > 2 else "文生视频", risk_level="中",
                 risk_note="氛围不能遮蔽商品主题"),
        ShotPlan(id="s2", order=2, title="商品登场", duration=4,
                 scene=f"清晰展示{product}的整体外观和真实使用环境。", camera="中景跟随，慢速前移",
                 purpose="让顾客清楚看见真实商品", evidence=f"商品主体：{product}", source=source(0, "商品正面图"),
                 generation_method="图生视频", risk_level="中" if asset_count else "高",
                 risk_note="重点检查包装、文字与Logo一致性" if asset_count else "缺少商品参考图，建议补充"),
        ShotPlan(id="s3", order=3, title="核心卖点", duration=5,
                 scene=f"用材质、制作过程或使用细节证明“{evidence}”。", camera="微距特写，轻微慢动作",
                 overlay=evidence, purpose="把核心卖点转化为视觉证据", evidence=evidence,
                 source=source(1, "商品细节或制作过程"), generation_method="图生视频",
                 risk_level="中" if asset_count > 1 else "高", risk_note="复核材质和商品细节真实性"),
        ShotPlan(id="s4", order=4, title="使用体验", duration=3,
                 scene=f"{audience}自然体验{product}，呈现可信的使用反馈。", camera="侧面近景，轻微环绕",
                 purpose="让卖点落到真实使用体验", evidence=f"{audience}使用{product}", source=source(2, "人物使用场景"),
                 generation_method="真实素材运镜" if asset_count > 2 else "文生视频", risk_level="中",
                 risk_note="人物动作保持简单，避免手部错误"),
        ShotPlan(id="s5", order=5, title="行动收尾", duration=3,
                 scene=f"商品定格并引导顾客{action}。", camera="静态产品特写",
                 overlay="｜".join(item for item in [brief.price, action] if item), purpose="准确传递价格与行动路径",
                 evidence="；".join(item for item in [brief.price, action] if item), source=source(0, "商品主图"),
                 generation_method="确定性合成", risk_level="低", risk_note="文字由合成层叠加，不让视频模型生成"),
    ]
    cost = round(sum(shot.duration * RATES[shot.generation_method] for shot in shots), 2)
    return PlanResponse(strategy_id=strategy_id, strategy_name=strategy_name, rationale=rationale,
                        shots=shots, estimated_cost=cost, planner_provider=provider)

