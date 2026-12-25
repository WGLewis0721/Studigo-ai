"""Checks the timing in voice-data.ts against the Montreal Forced Aligner, which knows nothing about voice.py.

    python scripts/character/voice_check.py

Fails when a word starts more than 80 ms from where the aligner puts it. Runs on GitHub, in the aligner's own environment.
"""
import json, re, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
import voice

LIMIT = .08
# Words where the recording shows the aligner is the one that is late or early. voice.py [folder] draws the pictures.
SEEN = {
    ("correct1", "nice"): "his voice starts humming the n at 0.08, before the aligner hears it",
    ("correct2", "knew"): "the n is held from 0.25 to 0.46, and the aligner gives it to the word before",
    ("done1", "you"): "the end of 'mostly' and the start of 'you' are one sound and one mouth shape",
}


def starts(name):
    """Each word's first sound, as (earliest, latest): a stop counts from when the mouth closes to when it opens."""
    spans, i, found = voice.timing(name)[0], 0, []
    for sounds in voice.LINES[name][1].split("|"):
        first, left = None, sum(p != "/" for p in sounds.split())
        while left:
            sound, kind, a, b = spans[i]; i += 1
            if not sound: continue
            if first is None: first = (a, b if kind == "closed" else a)
            left -= kind != "closed"
        found.append(first)
    return found


def main():
    said = dict(re.findall(r'(\w+): "([^"]+)"', (voice.ROOT / "packages/character/src/personality.ts").read_text(encoding="utf-8")))
    folder = Path(tempfile.mkdtemp()); heard = folder / "heard"; lines = folder / "lines"; lines.mkdir()
    for name in voice.LINES:
        subprocess.run(["ffmpeg", "-v", "error", "-i", str(voice.OUT / f"{name}.mp3"), "-ac", "1", "-ar", "16000", str(lines / f"{name}.wav")], check=True)
        (lines / f"{name}.lab").write_text(" ".join(re.sub(r"[^a-z' ]", "", said[name].lower()).split()))
    subprocess.run(["mfa", "align", str(lines), "english_us_arpa", "english_us_arpa", str(heard), "--output_format", "json", "--single_speaker", "--clean", "--beam", "100", "--retry_beam", "400"], check=True)
    off = []
    for name in voice.LINES:
        words = [w for w in json.loads((heard / f"{name}.json").read_text(encoding="utf-8"))["tiers"]["words"]["entries"] if w[2] and not w[2].startswith("<")]
        for (there, _, word), (early, late) in zip(words, starts(name), strict=True):
            miss = early - there if there < early else late - there if there > late else 0
            why = SEEN.get((name, word)) if abs(miss) > LIMIT else None
            if not why: off.append(abs(miss))
            print(f"{name:10} {word:10} ours {early:.2f}  heard {there:.2f}  {1000 * miss:+4.0f} ms{'  not counted: ' + why if why else '  <<<' if abs(miss) > LIMIT else ''}")
    print(f"{len(off)} words: half within {1000 * np.median(off):.0f} ms, the worst {1000 * max(off):.0f} ms")
    sys.exit(int(max(off) > LIMIT))


main()
