"""Checks the timing in voice-data.ts against a trained speech aligner that knows nothing about voice.py.

    python scripts/character/voice_check.py

Fails when a word starts more than 80 ms from where the aligner hears it. Runs on GitHub: the model is 1.2 GB.
"""
import re, subprocess, sys
import numpy as np, torch
from torchaudio.pipelines import MMS_FA
import voice

LIMIT = .08


def main():
    said = dict(re.findall(r'(\w+): "([^"]+)"', (voice.ROOT / "packages/character/src/personality.ts").read_text(encoding="utf-8")))
    model, tokens, aligner = MMS_FA.get_model(with_star=False).eval(), MMS_FA.get_tokenizer(), MMS_FA.get_aligner()
    off = []
    for name in voice.LINES:
        words = [w for w in (re.sub(r"[^a-z']", "", w.lower()) for w in said[name].split()) if w]
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(voice.OUT / f"{name}.mp3"), "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True, check=True).stdout
        wave = torch.from_numpy(np.frombuffer(raw, np.float32).copy())[None]
        with torch.inference_mode(): sound, _ = model(wave)
        heard = [s[0].start * wave.shape[1] / sound.shape[1] / 16000 for s in aligner(sound[0], tokens(words))]
        spans, i = voice.timing(name)[0], 0
        for word, sounds, there in zip(words, voice.LINES[name][1].split("|"), heard, strict=True):
            first, count = None, sum(p != "/" for p in sounds.split())
            while count:
                sound_name, kind, a, _ = spans[i]; i += 1
                if not sound_name: continue
                # an aligner hears a stop when it opens, not when the lips or tongue close
                if first is None and kind != "closed": first = a
                if kind != "closed": count -= 1
            off.append(first - there)
            print(f"{name:10} {word:10} ours {first:.2f}  heard {there:.2f}  {1000 * (first - there):+4.0f} ms{'  <<<' if abs(first - there) > LIMIT else ''}")
    off = np.abs(off)
    print(f"{len(off)} words: half within {1000 * np.median(off):.0f} ms, the worst {1000 * off.max():.0f} ms")
    sys.exit(int(off.max() > LIMIT))


main()
