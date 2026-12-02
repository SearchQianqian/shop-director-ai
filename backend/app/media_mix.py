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


def _media_duration(path: Path) -> float:
    try:
        result = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
            check=True, capture_output=True, text=True, timeout=20,
        )
        return max(0.0, float(result.stdout.strip()))
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired, ValueError):
        return 0.0


def mix_media(payload: MediaMixCreate) -> str:
    job_id = uuid.uuid4().hex
    video_path = MEDIA_DIR / f"{job_id}-video.mp4"
    music_path = MEDIA_DIR / f"{job_id}-music.mp3"
    output_path = MEDIA_DIR / f"{job_id}.mp4"
    _download(payload.video_url, video_path)

    voiced_segments = [segment for segment in payload.segments if segment.voice_url]
    voice_paths: list[Path] = []
    if voiced_segments:
        for segment in voiced_segments:
            path = MEDIA_DIR / f"{job_id}-voice-{segment.order}.mp3"
            _download(segment.voice_url or "", path)
            voice_paths.append(path)
    elif payload.voice_url:
        path = MEDIA_DIR / f"{job_id}-voice.mp3"
        _download(payload.voice_url, path)
        voice_paths.append(path)
    else:
        raise MediaMixError("At least one voice track is required")

    extension_seconds = max(0.0, payload.duration_seconds - payload.source_duration_seconds)
    visual_filters: list[str] = []
    if extension_seconds:
        speed_ratio = payload.duration_seconds / payload.source_duration_seconds
        visual_filters.append(f"setpts={speed_ratio:.6f}*PTS")
    video_filter = ",".join(visual_filters) if visual_filters else "null"

    inputs = ["ffmpeg", "-y", "-i", str(video_path)]
    for voice_path in voice_paths:
        inputs.extend(["-i", str(voice_path)])

    audio_filters: list[str] = []
    if voiced_segments:
        voice_labels: list[str] = []
        for input_index, segment in enumerate(voiced_segments, start=1):
            label = f"voice_{segment.order}"
            delay_ms = round(segment.start_seconds * 1000)
            voice_budget = max(1.0, segment.duration_seconds - 1.0)
            source_duration = _media_duration(voice_paths[input_index - 1])
            tempo = max(1.0, source_duration / voice_budget) if source_duration else 1.0
            audio_filters.append(
                f"[{input_index}:a]atrim=start=0,asetpts=PTS-STARTPTS,atempo={tempo:.6f},"
                f"apad=pad_dur={voice_budget:.3f},atrim=duration={voice_budget:.3f},"
                f"adelay={delay_ms}:all=1[{label}]"
            )
            voice_labels.append(f"[{label}]")
        audio_filters.append(
            f"{''.join(voice_labels)}amix=inputs={len(voice_labels)}:duration=longest:normalize=0,"
            f"atrim=duration={payload.duration_seconds:.3f}[voice_timeline]"
        )
    else:
        audio_filters.append(
            f"[1:a]atrim=start=0:end={payload.duration_seconds:.3f},apad=pad_dur={payload.duration_seconds:.3f},"
            f"atrim=duration={payload.duration_seconds:.3f}[voice_timeline]"
        )

    if payload.music_url:
        _download(payload.music_url, music_path)
        music_index = len(voice_paths) + 1
        inputs.extend(["-i", str(music_path)])
        fade_out_at = max(0.0, payload.duration_seconds - 1.2)
        audio_filters.extend([
            "[voice_timeline]asplit=2[voice_main][voice_sidechain]",
            f"[{music_index}:a]aloop=loop=-1:size=529200,volume={payload.music_volume},"
            f"afade=t=in:st=0:d=0.8,afade=t=out:st={fade_out_at:.2f}:d=1.2[music]",
            "[music][voice_sidechain]sidechaincompress=threshold=0.035:ratio=8:attack=25:release=420[ducked]",
            f"[voice_main][ducked]amix=inputs=2:duration=longest:dropout_transition=0,atrim=duration={payload.duration_seconds:.3f}[a]",
        ])
    else:
        audio_filters.append("[voice_timeline]anull[a]")
    filter_graph = ";".join(audio_filters + [f"[0:v]{video_filter}[v]"])
    command = inputs + ["-filter_complex", filter_graph, "-map", "[v]", "-map", "[a]", "-t", str(payload.duration_seconds),
                        "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p",
                        "-c:a", "aac", "-b:a", "160k", str(output_path)]
    try:
        subprocess.run(command, check=True, capture_output=True, timeout=180)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        detail = getattr(exc, "stderr", b"")
        if isinstance(detail, bytes):
            detail = detail.decode("utf-8", errors="ignore")[-2400:]
        raise MediaMixError(f"FFmpeg mix failed: {detail}") from exc
    finally:
        for temporary in (video_path, music_path, *voice_paths):
            temporary.unlink(missing_ok=True)
    return output_path.name
