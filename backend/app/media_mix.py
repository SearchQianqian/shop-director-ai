from __future__ import annotations

import subprocess
import uuid
import re
from pathlib import Path
from urllib.parse import urlparse

import httpx

from .schemas import MediaMixCreate


MEDIA_DIR = Path("/tmp/shop-director-media")
MEDIA_DIR.mkdir(parents=True, exist_ok=True)
MAX_DOWNLOAD_BYTES = 120 * 1024 * 1024
FONT_FILE = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"


class MediaMixError(RuntimeError):
    pass


def _split_captions(text: str, *, max_chars: int = 18) -> list[str]:
    """Split spoken Chinese copy into short, screen-safe caption lines."""
    sentences = [item.strip() for item in re.split(r"(?<=[。！？!?；;])", text) if item.strip()]
    captions: list[str] = []
    for sentence in sentences:
        sentence = sentence.rstrip("。！？!?；;")
        while len(sentence) > max_chars:
            split_at = max((sentence.rfind(mark, 0, max_chars + 1) for mark in "，、：,"), default=-1)
            split_at = split_at + 1 if split_at >= max_chars // 2 else max_chars
            captions.append(sentence[:split_at].strip("，、：,"))
            sentence = sentence[split_at:].strip("，、：,")
        if sentence:
            captions.append(sentence)
    return captions[:12]


def _srt_time(seconds: float) -> str:
    milliseconds = max(0, round(seconds * 1000))
    hours, milliseconds = divmod(milliseconds, 3_600_000)
    minutes, milliseconds = divmod(milliseconds, 60_000)
    secs, milliseconds = divmod(milliseconds, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{milliseconds:03d}"


def _write_srt(text: str, duration: float, destination: Path) -> bool:
    captions = _split_captions(text)
    if not captions:
        return False
    start_padding = min(0.35, duration * 0.03)
    usable = max(0.5, duration - start_padding - 0.25)
    weights = [max(4, len(item)) for item in captions]
    total_weight = sum(weights)
    cursor = start_padding
    blocks: list[str] = []
    for index, (caption, weight) in enumerate(zip(captions, weights), start=1):
        segment = usable * weight / total_weight
        end = min(duration, cursor + segment)
        blocks.append(f"{index}\n{_srt_time(cursor)} --> {_srt_time(end)}\n{caption}\n")
        cursor = end
    destination.write_text("\n".join(blocks), encoding="utf-8")
    return True


def _write_segmented_srt(segments: list, duration: float, destination: Path) -> bool:
    blocks: list[str] = []
    caption_index = 1
    for segment in segments:
        captions = _split_captions(segment.narration)
        if not captions:
            continue
        start = min(duration, segment.start_seconds)
        end = min(duration, start + segment.duration_seconds)
        usable = max(0.2, end - start)
        weights = [max(4, len(item)) for item in captions]
        total_weight = sum(weights)
        cursor = start
        for caption, weight in zip(captions, weights):
            caption_end = min(end, cursor + usable * weight / total_weight)
            blocks.append(f"{caption_index}\n{_srt_time(cursor)} --> {_srt_time(caption_end)}\n{caption}\n")
            cursor = caption_end
            caption_index += 1
    if not blocks:
        return False
    destination.write_text("\n".join(blocks), encoding="utf-8")
    return True


def _write_label(text: str, destination: Path) -> bool:
    clean = " ".join(text.replace("\n", " ").split()).strip()
    if not clean:
        return False
    destination.write_text(clean, encoding="utf-8")
    return True


def _download(url: str, destination: Path) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"https", "http"} or not parsed.netloc:
        raise MediaMixError("Only HTTP(S) media URLs are supported")
    total = 0
    try:
        with httpx.stream("GET", url, follow_redirects=True, timeout=120) as response:
            response.raise_for_status()
            with destination.open("wb") as output:
                for chunk in response.iter_bytes():
                    total += len(chunk)
                    if total > MAX_DOWNLOAD_BYTES:
                        raise MediaMixError("Media file exceeds 120 MB limit")
                    output.write(chunk)
    except httpx.HTTPError as exc:
        raise MediaMixError(f"Unable to download media: {exc}") from exc


def mix_media(payload: MediaMixCreate) -> str:
    job_id = uuid.uuid4().hex
    video_path = MEDIA_DIR / f"{job_id}-video.mp4"
    voice_path = MEDIA_DIR / f"{job_id}-voice.mp3"
    music_path = MEDIA_DIR / f"{job_id}-music.mp3"
    output_path = MEDIA_DIR / f"{job_id}.mp4"
    subtitle_path = MEDIA_DIR / f"{job_id}.srt"
    brand_path = MEDIA_DIR / f"{job_id}-brand.txt"
    price_path = MEDIA_DIR / f"{job_id}-price.txt"
    cta_path = MEDIA_DIR / f"{job_id}-cta.txt"
    _download(payload.video_url, video_path)
    _download(payload.voice_url, voice_path)

    has_subtitles = (_write_segmented_srt(payload.segments, payload.duration_seconds, subtitle_path)
                     if payload.segments else _write_srt(payload.voiceover_text, payload.duration_seconds, subtitle_path))
    has_brand = _write_label(payload.brand or payload.product, brand_path)
    has_price = _write_label(payload.price, price_path)
    has_cta = _write_label(payload.cta, cta_path)
    extension_seconds = max(0.0, payload.duration_seconds - payload.source_duration_seconds)
    visual_filters: list[str] = []
    if extension_seconds:
        visual_filters.append(f"tpad=stop_mode=clone:stop_duration={extension_seconds:.2f}")
    if has_subtitles:
        visual_filters.append(
            f"subtitles={subtitle_path}:fontsdir=/usr/share/fonts/opentype/noto:"
            "force_style='FontName=Noto Sans CJK SC,FontSize=16,PrimaryColour=&H00FFFFFF,"
            "OutlineColour=&H8A000000,BorderStyle=3,Outline=1,Shadow=0,MarginV=46,Alignment=2'"
        )
    if has_brand:
        visual_filters.extend([
            "drawbox=x=22:y=22:w=210:h=48:color=black@0.48:t=fill",
            f"drawtext=fontfile={FONT_FILE}:textfile={brand_path}:fontcolor=white:fontsize=22:x=38:y=34",
        ])
    for segment in payload.segments:
        segment_path = MEDIA_DIR / f"{job_id}-segment-{segment.order}.txt"
        if not _write_label(segment.overlay, segment_path):
            continue
        start = min(payload.duration_seconds, segment.start_seconds)
        end = min(payload.duration_seconds, start + segment.duration_seconds)
        visual_filters.append(
            f"drawtext=fontfile={FONT_FILE}:textfile={segment_path}:fontcolor=white:fontsize=23:"
            f"x=(w-text_w)/2:y=h*0.18:box=1:boxcolor=black@0.45:boxborderw=10:"
            f"enable='between(t\\,{start:.2f}\\,{end:.2f})'"
        )
    end_start = max(0.0, payload.duration_seconds - 3.8)
    if has_price:
        visual_filters.extend([
            f"drawbox=x=22:y=h-178:w=250:h=62:color=0x7B4DFF@0.92:t=fill:enable='gte(t\\,{end_start:.2f})'",
            f"drawtext=fontfile={FONT_FILE}:textfile={price_path}:fontcolor=white:fontsize=28:x=40:y=h-163:enable='gte(t\\,{end_start:.2f})'",
        ])
    if has_cta:
        visual_filters.append(
            f"drawtext=fontfile={FONT_FILE}:textfile={cta_path}:fontcolor=white:fontsize=19:"
            f"x=30:y=h-98:box=1:boxcolor=black@0.58:boxborderw=12:enable='gte(t\\,{end_start:.2f})'"
        )
    video_filter = ",".join(visual_filters) if visual_filters else "null"

    if payload.music_url:
        _download(payload.music_url, music_path)
        fade_out_at = max(0.0, payload.duration_seconds - 1.2)
        filter_graph = (
            f"[1:a]volume=1.0,apad=pad_dur=120,asplit=2[voice_main][voice_sidechain];"
            f"[2:a]aloop=loop=-1:size=529200,volume={payload.music_volume},"
            f"afade=t=in:st=0:d=0.8,afade=t=out:st={fade_out_at:.2f}:d=1.2[music];"
            "[music][voice_sidechain]sidechaincompress=threshold=0.035:ratio=8:attack=25:release=420[ducked];"
            "[voice_main][ducked]amix=inputs=2:duration=longest:dropout_transition=2[a];"
            f"[0:v]{video_filter}[v]"
        )
        command = ["ffmpeg", "-y", "-i", str(video_path), "-i", str(voice_path), "-i", str(music_path),
                   "-filter_complex", filter_graph, "-map", "[v]", "-map", "[a]", "-c:v", "libx264",
                   "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p",
                   "-c:a", "aac", "-b:a", "160k", "-shortest", str(output_path)]
    else:
        command = ["ffmpeg", "-y", "-i", str(video_path), "-i", str(voice_path),
                   "-filter_complex", f"[1:a]apad=pad_dur=60[a];[0:v]{video_filter}[v]",
                   "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast",
                   "-crf", "21", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k",
                   "-shortest", str(output_path)]
    try:
        subprocess.run(command, check=True, capture_output=True, timeout=180)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        detail = getattr(exc, "stderr", b"")
        if isinstance(detail, bytes):
            detail = detail.decode("utf-8", errors="ignore")[-2400:]
        raise MediaMixError(f"FFmpeg mix failed: {detail}") from exc
    finally:
        for temporary in (video_path, voice_path, music_path, subtitle_path, brand_path, price_path, cta_path):
            temporary.unlink(missing_ok=True)
    return output_path.name
