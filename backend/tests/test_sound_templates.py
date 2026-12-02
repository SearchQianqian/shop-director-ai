from pathlib import Path

from app.sound_templates import MUSIC_TEMPLATES, ensure_sound_assets, select_music


def test_music_templates_are_generated_and_selectable(monkeypatch, tmp_path: Path):
    import app.sound_templates as sounds

    monkeypatch.setattr(sounds, "MEDIA_DIR", tmp_path)
    ensure_sound_assets()

    assert len(MUSIC_TEMPLATES) == 4
    assert all((tmp_path / template.filename).stat().st_size > 100_000 for template in MUSIC_TEMPLATES)
    assert select_music("轻快、促销、行动感").id == "upbeat-sale"
    assert select_music("高级、克制、有质感").id == "premium-product"
