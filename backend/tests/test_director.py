from app.director import create_plan
from app.schemas import BriefInput


def test_price_and_cta_choose_conversion_strategy() -> None:
    plan = create_plan(BriefInput(product="桂花拿铁", goal="推广新品", price="19.9元", cta="本周到店"), 1)
    assert plan.strategy_id == "conversion"
    assert len(plan.shots) == 5
    assert plan.shots[-1].generation_method == "确定性合成"
    assert "19.9元" in plan.shots[-1].overlay


def test_missing_product_asset_is_high_risk() -> None:
    plan = create_plan(BriefInput(goal="做一支氛围短片"), 0)
    assert plan.strategy_id == "emotion"
    assert plan.shots[1].risk_level == "高"

