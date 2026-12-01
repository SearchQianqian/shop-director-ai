import logging
import time

from .schemas import BriefInput, PlanResponse, ShotPlan


logger = logging.getLogger("shop_director.director")
logger.setLevel(logging.INFO)


RATES = {"文生视频": 0.26, "图生视频": 0.29, "真实素材运镜": 0.08, "确定性合成": 0.02}

DIRECTOR_SYSTEM_PROMPT = (
    "你是服务小店商家的短视频导演。把经营目标转成一套可执行、可信、低成本的五镜头方案。"
    "总时长控制在15到30秒；价格、优惠、品牌事实只能来自输入；精确文字放在overlay中，"
    "不要要求视频模型直接生成文字；优先使用真实素材，并明确每个镜头的风险。"
)


def director_user_prompt(brief: BriefInput, asset_count: int) -> str:
    allowed_sources = "、".join(f"已上传素材 {index:02d}" for index in range(1, asset_count + 1)) or "无"
    return (
        f"商家信息：{brief.model_dump_json(exclude_none=True)}\n"
        f"已上传真实素材数量：{asset_count}\n"
        f"允许引用的真实素材编号：{allowed_sources}。没有提供素材内容描述，因此不得猜测素材画面；"
        "不能确认的镜头必须把source写成‘待上传：具体素材需求’。\n"
        "请输出一套完整的五镜头竖屏短视频方案。"
    )


def normalize_plan(plan: PlanResponse, provider: str) -> PlanResponse:
    normalized_shots = [
        shot.model_copy(update={"id": f"s{index}", "order": index, "status": "ready", "progress": 0,
                                "retry_count": 0})
        for index, shot in enumerate(plan.shots[:5], start=1)
    ]
    if len(normalized_shots) != 5:
        raise RuntimeError("Director model must return exactly five shots")
    cost = round(sum(shot.duration * RATES[shot.generation_method] for shot in normalized_shots), 2)
    return plan.model_copy(update={"shots": normalized_shots, "estimated_cost": cost,
                                   "planner_provider": provider})


def create_mock_plan(brief: BriefInput, asset_count: int, provider: str = "mock") -> PlanResponse:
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


def create_openai_plan(brief: BriefInput, asset_count: int, model: str, api_key: str) -> PlanResponse:
    from openai import OpenAI

    client = OpenAI(api_key=api_key)
    response = client.responses.parse(
        model=model,
        input=[
            {
                "role": "developer",
                "content": (
                    DIRECTOR_SYSTEM_PROMPT
                ),
            },
            {
                "role": "user",
                "content": (
                    director_user_prompt(brief, asset_count)
                ),
            },
        ],
        text_format=PlanResponse,
    )
    plan = response.output_parsed
    if plan is None:
        raise RuntimeError("Director model returned no structured plan")
    return normalize_plan(plan, f"openai:{model}")


def create_groq_plan(brief: BriefInput, asset_count: int, model: str, api_key: str,
                     base_url: str) -> PlanResponse:
    """Use Groq's OpenAI-compatible endpoint with Qwen structured output."""
    from openai import OpenAI

    client = OpenAI(api_key=api_key, base_url=base_url)
    started_at = time.monotonic()
    last_error: Exception | None = None
    for attempt in range(1, 3):
        try:
            completion = client.chat.completions.parse(
                model=model,
                messages=[
                    {"role": "system", "content": DIRECTOR_SYSTEM_PROMPT},
                    {"role": "user", "content": director_user_prompt(brief, asset_count)},
                ],
                response_format=PlanResponse,
                reasoning_effort="none",
                temperature=0.3 if attempt == 1 else 0.1,
                timeout=45,
            )
            plan = completion.choices[0].message.parsed
            if plan is None:
                refusal = completion.choices[0].message.refusal
                raise RuntimeError(f"Qwen returned no structured plan: {refusal or 'empty response'}")
            normalized = normalize_plan(plan, f"groq:{model}")
            logger.info("director_success provider=groq model=%s attempt=%s latency_ms=%s request_id=%s",
                        model, attempt, round((time.monotonic() - started_at) * 1000), completion.id)
            return normalized
        except Exception as exc:
            last_error = exc
            status_code = getattr(exc, "status_code", None)
            logger.warning("director_attempt_failed provider=groq model=%s attempt=%s error=%s status=%s",
                           model, attempt, type(exc).__name__, status_code)
            if attempt == 1:
                response = getattr(exc, "response", None)
                retry_after = response.headers.get("retry-after") if response is not None else None
                try:
                    delay = min(float(retry_after), 12.0) if retry_after else 1.0
                except (TypeError, ValueError):
                    delay = 1.0
                time.sleep(max(delay, 0.0))
    assert last_error is not None
    raise last_error


def create_plan(brief: BriefInput, asset_count: int, provider: str = "mock", *, model: str = "",
                api_key: str = "", fallback_to_mock: bool = True,
                groq_base_url: str = "https://api.groq.com/openai/v1") -> PlanResponse:
    if provider == "openai":
        try:
            if not api_key:
                raise RuntimeError("OPENAI_API_KEY is required when DIRECTOR_PROVIDER=openai")
            return create_openai_plan(brief, asset_count, model, api_key)
        except Exception as exc:
            logger.warning("director_fallback provider=openai model=%s error=%s",
                           model, type(exc).__name__)
            if not fallback_to_mock:
                raise
            return create_mock_plan(brief, asset_count, "mock-fallback")
    if provider == "groq":
        try:
            if not api_key:
                raise RuntimeError("GROQ_API_KEY is required when DIRECTOR_PROVIDER=groq")
            return create_groq_plan(brief, asset_count, model or "qwen/qwen3.8-27b", api_key,
                                    groq_base_url)
        except Exception as exc:
            logger.warning("director_fallback provider=groq model=%s error=%s status=%s",
                           model, type(exc).__name__, getattr(exc, "status_code", None))
            if not fallback_to_mock:
                raise
            return create_mock_plan(brief, asset_count, "mock-fallback")
    return create_mock_plan(brief, asset_count, provider)

