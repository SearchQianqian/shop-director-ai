from __future__ import annotations

import subprocess
import uuid
from pathlib import Path
from urllib.parse import urlparse

import httpx

from .schemas import MediaMixCreate


MEDIA_DIR = Path("/tmp/shop-director-media")
MEDIA_DIR.mkdir(parents=True, exist_ok=True)
MAX_DOWNLOAD_BYTES = 120 * 1024 * 1024


class MediaMixError(RuntimeError):
    pass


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
    _download(payload.video_url, video_path)
    _download(payload.voice_url, voice_path)

    if payload.music_url:
        _download(payload.music_url, music_path)
        fade_out_at = max(0.0, payload.duration_seconds - 1.2)
        filter_graph = (
            f"[1:a]volume=1.0,apad=pad_dur=120[voice];"
            f"[2:a]aloop=loop=-1:size=529200,volume={payload.music_volume},"
            f"afade=t=in:st=0:d=0.8,afade=t=out:st={fade_out_at:.2f}:d=1.2[music];"
            "[music][voice]sidechaincompress=threshold=0.035:ratio=8:attack=25:release=420[ducked];"
            "[voice][ducked]amix=inputs=2:duration=longest:dropout_transition=2[a]"
        )
        command = ["ffmpeg", "-y", "-i", str(video_path), "-i", str(voice_path), "-i", str(music_path),
                   "-filter_complex", filter_graph, "-map", "0:v:0", "-map", "[a]", "-c:v", "copy",
                   "-c:a", "aac", "-b:a", "160k", "-shortest", str(output_path)]
    else:
        command = ["ffmpeg", "-y", "-i", str(video_path), "-i", str(voice_path),
                   "-filter_complex", "[1:a]apad=pad_dur=60[a]", "-map", "0:v:0", "-map", "[a]",
                   "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", str(output_path)]
    try:
        subprocess.run(command, check=True, capture_output=True, timeout=180)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        detail = getattr(exc, "stderr", b"")
        if isinstance(detail, bytes):
            detail = detail.decode("utf-8", errors="ignore")[-800:]
        raise MediaMixError(f"FFmpeg mix failed: {detail}") from exc
    finally:
        for temporary in (video_path, voice_path, music_path):
            temporary.unlink(missing_ok=True)
    return output_path.name
