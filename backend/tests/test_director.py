from app.director import create_plan, director_user_prompt
from app.schemas import BriefInput


def test_price_and_cta_choose_conversion_strategy() -> None:
    plan = create_plan(BriefInput(product="桂花拿铁", goal="推广新品", price="19.9元", cta="本周到店"), 1)
    assert plan.strategy_id == "conversion"
    assert len(plan.shots) == 5
    assert plan.shots[-1].generation_method == "图生视频"
    assert "推进" in plan.shots[-1].camera
    assert "19.9元" in plan.shots[-1].overlay


def test_missing_product_asset_is_high_risk() -> None:
    plan = create_plan(BriefInput(goal="做一支氛围短片"), 0)
    assert plan.strategy_id == "emotion"
    assert plan.shots[1].risk_level == "高"


def test_openai_configuration_can_fall_back_without_key() -> None:
    plan = create_plan(BriefInput(product="测试商品"), 0, "openai", api_key="", fallback_to_mock=True)
    assert plan.planner_provider == "mock-fallback"


def test_groq_configuration_can_fall_back_without_key() -> None:
    plan = create_plan(BriefInput(product="测试商品"), 0, "groq", api_key="", fallback_to_mock=True)
    assert plan.planner_provider == "mock-fallback"


def test_prompt_forbids_inventing_unseen_assets() -> None:
    prompt = director_user_prompt(BriefInput(product="测试商品"), 2)
    assert "已上传素材 01、已上传素材 02" in prompt
    assert "不得猜素材画面" in prompt
    assert "已上传素材 03" not in prompt


def test_prompt_omits_backend_generated_fields() -> None:
    prompt = director_user_prompt(BriefInput(product="测试商品"), 0)
    assert "estimated_cost" not in prompt
    assert "planner_provider" not in prompt
    assert "retry_count" not in prompt

