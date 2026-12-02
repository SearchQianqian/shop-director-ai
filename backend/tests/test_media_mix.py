from pathlib import Path

from app.media_mix import _split_captions, _srt_time, _write_segmented_srt, _write_srt
from app.schemas import MediaMixCreate, MediaSegment


def test_split_captions_keeps_lines_screen_safe() -> None:
    captions = _split_captions("真桂花蜜，低甜现磨咖啡。今天到店，新品价十九块九！")
    assert captions
    assert all(len(item) <= 18 for item in captions)
    assert captions[0].startswith("真桂花蜜")


def test_srt_time_formats_milliseconds() -> None:
    assert _srt_time(65.432) == "00:01:05,432"


def test_write_srt_distributes_voiceover(tmp_path: Path) -> None:
    destination = tmp_path / "captions.srt"
    assert _write_srt("第一句话。第二句话更长一些。", 8.0, destination)
    content = destination.read_text(encoding="utf-8")
    assert "第一句话" in content
    assert "第二句话更长一些" in content
    assert "-->" in content


def test_media_mix_accepts_longer_final_duration() -> None:
    payload = MediaMixCreate(video_url="https://example.com/video.mp4", voice_url="https://example.com/voice.mp3",
                             duration_seconds=20, source_duration_seconds=15)
    assert payload.duration_seconds - payload.source_duration_seconds == 5


def test_segmented_subtitles_follow_shot_timeline(tmp_path: Path) -> None:
    destination = tmp_path / "segments.srt"
    segments = [
        MediaSegment(order=1, start_seconds=0, duration_seconds=4, narration="第一镜旁白", overlay="开场"),
        MediaSegment(order=2, start_seconds=4, duration_seconds=5, narration="第二镜旁白", overlay="卖点"),
    ]
    assert _write_segmented_srt(segments, 20, destination)
    content = destination.read_text(encoding="utf-8")
    assert "00:00:00,000 --> 00:00:04,000" in content
    assert "00:00:04,000 --> 00:00:09,000" in content
