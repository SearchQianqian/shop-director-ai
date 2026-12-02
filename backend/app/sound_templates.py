from __future__ import annotations

import math
import random
import struct
import wave
from dataclasses import dataclass
from pathlib import Path

from .media_mix import MEDIA_DIR


SAMPLE_RATE = 22_050


@dataclass(frozen=True)
class SoundTemplate:
    id: str
    name: str
    description: str
    keywords: tuple[str, ...]
    filename: str


MUSIC_TEMPLATES = (
    SoundTemplate("warm-life", "温暖生活", "木质感、轻松，适合咖啡与本地生活", ("温暖", "生活", "治愈", "咖啡", "自然"), "bgm-warm-life.wav"),
    SoundTemplate("upbeat-sale", "轻快促销", "节奏明确但不抢旁白，适合新品与到店转化", ("轻快", "促销", "新品", "活力", "行动"), "bgm-upbeat-sale.wav"),
    SoundTemplate("premium-product", "高级产品", "克制、精致，适合材质与产品特写", ("高级", "质感", "克制", "产品", "精致"), "bgm-premium-product.wav"),
    SoundTemplate("calm-story", "治愈叙事", "舒缓、留白，适合人物故事与品牌氛围", ("治愈", "舒缓", "故事", "情绪", "氛围"), "bgm-calm-story.wav"),
)


def _write_wave(path: Path, samples: list[float]) -> None:
    peak = max(max(abs(value) for value in samples), 0.001)
    scale = 0.82 / peak
    payload = b"".join(struct.pack("<h", int(max(-1, min(1, value * scale)) * 32767)) for value in samples)
    with wave.open(str(path), "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(SAMPLE_RATE)
        output.writeframes(payload)


def _tone(frequency: float, time: float, softness: float = 1.0) -> float:
    return math.sin(2 * math.pi * frequency * time) + 0.2 * softness * math.sin(4 * math.pi * frequency * time)


def _music_samples(template_id: str, seconds: int = 24) -> list[float]:
    presets = {
        "warm-life": ([261.63, 329.63, 392.00, 493.88], 92, 0.18),
        "upbeat-sale": ([293.66, 369.99, 440.00, 554.37], 116, 0.24),
        "premium-product": ([220.00, 277.18, 329.63, 415.30], 78, 0.13),
        "calm-story": ([196.00, 246.94, 293.66, 369.99], 68, 0.12),
    }
    chord, bpm, pulse = presets[template_id]
    beat = 60 / bpm
    samples: list[float] = []
    rng = random.Random(template_id)
    for index in range(SAMPLE_RATE * seconds):
        time = index / SAMPLE_RATE
        bar_position = time % (beat * 4)
        note_index = int(time / (beat * 2)) % len(chord)
        root = chord[note_index]
        pad = 0.12 * _tone(root / 2, time, 0.35) + 0.07 * _tone(root, time, 0.25)
        pluck_phase = bar_position % beat
        pluck_env = math.exp(-pluck_phase * (5.2 if template_id == "upbeat-sale" else 3.4))
        pluck = pulse * pluck_env * _tone(root * (2 if template_id != "calm-story" else 1), time, 0.15)
        kick_phase = bar_position % (beat * (1 if template_id == "upbeat-sale" else 2))
        kick = 0.08 * math.exp(-kick_phase * 14) * math.sin(2 * math.pi * (72 - 24 * min(kick_phase, .2)) * time)
        air = (rng.random() * 2 - 1) * (0.003 if template_id in {"warm-life", "calm-story"} else 0.001)
        fade = min(1, time / 1.1, (seconds - time) / 1.2)
        samples.append((pad + pluck + kick + air) * max(0, fade))
    return samples


def _effect_samples(kind: str, seconds: float = 1.2) -> list[float]:
    rng = random.Random(kind)
    samples: list[float] = []
    for index in range(int(SAMPLE_RATE * seconds)):
        time = index / SAMPLE_RATE
        if kind == "soft-pop":
            value = math.exp(-time * 7) * (_tone(520 - 160 * time, time, .3) + .15 * (rng.random() * 2 - 1))
        elif kind == "sparkle":
            value = math.exp(-time * 4.5) * (.55 * _tone(880, time, .2) + .35 * _tone(1320, time, .1))
        else:
            value = math.exp(-time * 3.2) * .5 * _tone(330 + 160 * time, time, .2)
        samples.append(value)
    return samples


def ensure_sound_assets() -> None:
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    for template in MUSIC_TEMPLATES:
        path = MEDIA_DIR / template.filename
        if not path.exists():
            _write_wave(path, _music_samples(template.id))
    effects = {"soft-pop": "sfx-soft-pop.wav", "sparkle": "sfx-sparkle.wav", "transition": "sfx-transition.wav"}
    for effect_id, filename in effects.items():
        path = MEDIA_DIR / filename
        if not path.exists():
            _write_wave(path, _effect_samples(effect_id))


def select_music(mood: str) -> SoundTemplate:
    normalized = mood.lower()
    return max(MUSIC_TEMPLATES, key=lambda item: sum(keyword.lower() in normalized for keyword in item.keywords))

