"""Cuts Studigo's recorded lines for the app and times his mouth to them.

    python scripts/character/voice.py [folder for the check pictures]

Writes apps/web/public/mascot/character/voice/<line>.mp3 and packages/character/src/voice-data.ts.
The sounds of each line are written out below. Their timing is fitted to the recording.
Needs ffmpeg, numpy, librosa, and Pillow for the pictures.
"""
import json, re, subprocess, sys
from pathlib import Path
import librosa, numpy as np

ROOT = Path(__file__).resolve().parents[2]
TAKES = ROOT / "assets/voice/studigo-benji"
OUT = ROOT / "apps/web/public/mascot/character/voice"
DATA = ROOT / "packages/character/src/voice-data.ts"

# line: (the pieces of recording, its sounds by word). "/" is a pause you can hear, DX the quick t in "at a", N: a held n, D: the hum before a d.
B, C = "take-B/B_%s.mp3", "take-C/C_all.mp3"
STEP = "W AH N|S T EH P|AE DX|AH|T AY M"
LINES = {
    "correct1": ([(B % "07", 0, 9)], "N AY S"),
    "correct2": ([(B % "08", 0, 9)], "Y UW|N: UW|DH AE T|W AH N"),
    "comeback1": ([(C, 2.30, 3.90)], "Y UW|G AA DX|IH T|B AE K"),
    "wrong1": ([(C, 0, 2.30)], "UW /|L EH T S|L UH|K L OW S ER"),
    "wrong3": ([(B % "05b", 0, 9)], STEP),
    "stuck": ([(B % "05a", 0, 9), (B % "05b", 0, 9)], "S T AH K /|OW K EY /|" + STEP),
    "done1": ([(C, 5.25, 7.72)], "W IY|D: D IH D|IH T /|M OW S T L IY|Y UW"),
    "hello3": ([(B % "11", 0, 9)], "K AH M|AA N"),
    "lean3": ([(B % "04a", 0, 9)], "AE S K|M IY|S AH M TH IH NG"),
    "wake1": ([(C, 3.90, 5.25)], "AY|W AH Z|AH W EY K"),
    "tickle1": ([(C, 7.72, 9.72)], "HH EY /|DH AE|T IH K AH L Z"),
}

# sound: (kind, usual length in seconds, mouth shapes as (share of the length, shape, weight))
SOUNDS = {
    "AA": ("vowel", .13, [(1, "aa", 1)]), "AE": ("vowel", .13, [(1, "aa", .9)]), "AH": ("vowel", .08, [(1, "aa", .6)]),
    "EH": ("vowel", .10, [(1, "E", .95)]), "IH": ("vowel", .08, [(1, "I", .85)]), "IY": ("vowel", .12, [(1, "I", 1)]),
    "UH": ("vowel", .09, [(1, "U", .7)]), "UW": ("vowel", .13, [(1, "U", 1)]), "ER": ("vowel", .13, [(1, "RR", 1)]),
    "AY": ("vowel", .17, [(.6, "aa", 1), (.4, "I", .8)]), "EY": ("vowel", .15, [(.55, "E", 1), (.45, "I", .9)]), "OW": ("vowel", .15, [(.5, "O", 1), (.5, "U", .85)]),
    "W": ("glide", .06, [(1, "U", .95)]), "Y": ("glide", .05, [(1, "I", .8)]), "L": ("glide", .06, [(1, "nn", 1)]), "R": ("glide", .06, [(1, "RR", 1)]),
    "M": ("nasal", .07, [(1, "PP", 1)]), "N": ("nasal", .07, [(1, "nn", 1)]), "N:": ("nasal", .2, [(1, "nn", 1)]), "NG": ("nasal", .08, [(1, "kk", .8)]),
    "S": ("hiss", .11, [(1, "SS", 1)]), "Z": ("buzz", .09, [(1, "SS", .9)]),
    "F": ("breath", .09, [(1, "FF", 1)]), "TH": ("breath", .08, [(1, "TH", 1)]), "DH": ("breath", .05, [(1, "TH", .9)]), "HH": ("breath", .06, [(1, "E", .5)]),
    "P": ("stop", .08, [(1, "PP", 1)]), "B": ("stop", .07, [(1, "PP", 1)]), "T": ("stop", .07, [(1, "DD", 1)]), "D": ("stop", .06, [(1, "DD", 1)]), "D:": ("nasal", .08, [(1, "DD", 1)]),
    "DX": ("glide", .03, [(1, "DD", .8)]),
    "K": ("stop", .08, [(1, "kk", 1)]), "G": ("stop", .07, [(1, "kk", 1)]),
}
RATE, HOP = 16000, 160


def cut(pieces, path):
    """Joins the pieces, trims the silence at both ends and brings every line to one loudness."""
    joined = []
    for file, a, b in pieces:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(TAKES / file), "-ac", "1", "-ar", "44100", "-f", "f32le", "-"], capture_output=True, check=True).stdout
        y = np.frombuffer(raw, np.float32)[int(a * 44100):int(b * 44100)]
        loud = np.convolve(np.abs(y), np.ones(441) / 441, "same")
        on = np.flatnonzero(loud > loud.max() * .025)
        joined += [y[max(0, on[0] - 1323):on[-1] + 3528], np.zeros(int(.12 * 44100), np.float32)]
    y = np.concatenate(joined[:-1]).copy()
    fade = 441
    y[:fade] *= np.linspace(0, 1, fade); y[-fade * 3:] *= np.linspace(1, 0, fade * 3)
    active = y[np.abs(y) > np.abs(y).max() * .05]
    y *= min(.12 / np.sqrt((active ** 2).mean()), .89 / np.abs(y).max())
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", "44100", "-ac", "1", "-i", "-", "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "80k", str(path)], input=y.astype(np.float32).tobytes(), check=True)


def listen(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    y = np.frombuffer(raw, np.float32)
    power = np.abs(librosa.stft(y, n_fft=512, win_length=400, hop_length=HOP)) ** 2 + 1e-10
    f = librosa.fft_frequencies(sr=RATE, n_fft=512)
    band = lambda a, b: power[(f >= a) & (f < b)].sum(0)
    level = 10 * np.log10(band(80, 8000)); level -= np.percentile(level, 96)
    hiss = 10 * np.log10(band(3500, 8000) / band(80, 3500))
    pad = np.pad(y, 400)
    voiced = np.array([max((lambda w: np.correlate(w, w, "full")[len(w):] / (w @ w + 1e-9))(pad[i * HOP:i * HOP + 800] - pad[i * HOP:i * HOP + 800].mean())[26:130], default=0) for i in range(power.shape[1])])
    cep = librosa.feature.mfcc(S=librosa.power_to_db(librosa.feature.melspectrogram(S=power, sr=RATE, n_mels=40)), n_mfcc=13)[1:]
    ahead, behind = np.roll(cep, -2, 1), np.roll(cep, 2, 1)
    change = np.linalg.norm(ahead - behind, axis=0); change[:2] = change[-2:] = 0
    return y, power, level, hiss, voiced, change / (np.percentile(change, 90) + 1e-9)


under = lambda x, limit, width: -.5 * np.maximum(0, (limit - x) / width) ** 2
over = lambda x, limit, width: -.5 * np.maximum(0, (x - limit) / width) ** 2


def fits(kind, level, hiss, voiced):
    if kind == "vowel": return under(level, -17, 5) + under(voiced, .55, .2) + over(hiss, -8, 5)
    if kind == "fading": return under(level, -26, 5) + under(voiced, .4, .2) + over(hiss, -8, 5)
    if kind == "glide": return under(level, -20, 6) + over(level, -3, 4) + under(voiced, .5, .2) + over(hiss, -12, 5)
    if kind == "nasal": return under(level, -24, 6) + over(level, -6, 4) + under(voiced, .45, .2) + over(hiss, -13, 5)
    if kind == "hiss": return under(hiss, 0, 4) + over(voiced, .6, .2) + under(level, -34, 6)
    if kind == "buzz": return under(hiss, -6, 5) + under(level, -34, 6)
    if kind == "breath": return under(level, -38, 6) + over(level, -9, 5)
    if kind == "closed": return over(level, -20, 5)
    if kind == "burst": return under(level, -40, 8) + over(level, -5, 5)
    return over(level, -33, 4)  # silence


def align(words, level, hiss, voiced, change):
    """Best way to lay the sounds end to end over the recording."""
    parts = [("", "silence", .04, 0)]
    for w, word in enumerate(words):
        slow = 1.5 if w == len(words) - 1 else 1
        for p in word:
            if p == "/": continue
            kind, usual, _ = SOUNDS[p]
            parts += [(p, "closed", usual * .65, w), (p, "burst", usual * .35, w)] if kind == "stop" else [(p, "fading" if kind == "vowel" and slow > 1 else kind, usual * (slow if kind == "vowel" else 1), w)]
        parts.append(("", "pause" if "/" in word else "silence", .03, w))
    n = len(level); best = np.full((len(parts) + 1, n + 1), -np.inf); best[0, 0] = 0; back = np.zeros((len(parts) + 1, n + 1), int)
    for i, (_, kind, usual, _) in enumerate(parts):
        total = np.concatenate([[0], np.cumsum(fits(kind, level, hiss, voiced))]) * .5
        longest = 90 if kind in ("silence", "pause") else 45
        for t in range(n + 1):
            for d in range(0 if kind == "silence" else 12 if kind == "pause" else 1 if kind == "burst" else 3 if kind in ("vowel", "fading") else 2, min(longest, t) + 1):
                if best[i, t - d] == -np.inf: continue
                length = 0 if kind in ("silence", "pause") else -.5 * (np.log(d * HOP / RATE / usual) / .45) ** 2
                score = best[i, t - d] + total[t] - total[t - d] + length + (1.6 * min(1.3, change[min(t, n - 1)]) if d else 0)
                if score > best[i + 1, t]: best[i + 1, t] = score; back[i + 1, t] = d
    out, t = [], n
    for i in range(len(parts), 0, -1):
        d = back[i, t]; out.append((parts[i - 1][0], parts[i - 1][1], (t - d) * HOP / RATE, t * HOP / RATE)); t -= d
    return out[::-1]


def mouth(spans, level):
    """Sounds to mouth shapes. A louder vowel opens wider."""
    track = []
    for sound, kind, a, b in spans:
        if b <= a: continue
        if not sound:
            if b - a >= .05: track.append((a, "sil", 0))
            continue
        if kind == "burst": continue
        loud = level[int(a * RATE / HOP):max(int(a * RATE / HOP) + 1, int(b * RATE / HOP))].max()
        size = np.clip(1.12 + loud / 28, .7, 1.12) if SOUNDS[sound][0] == "vowel" else 1
        at = a
        for share, shape, weight in SOUNDS[sound][2]:
            track.append((at, shape, weight * size)); at += (b - a) * share
    if track[-1][1] != "sil": track.append((spans[-1][3], "sil", 0))
    return [(round(float(a), 3), s, round(float(w), 2)) for a, s, w in track]


def picture(name, power, spans, folder):
    from PIL import Image, ImageDraw
    zoom, tall = 6, 260
    db = np.clip((10 * np.log10(power) + 50) / 72, 0, 1)
    image = Image.fromarray((db[::-1] * 255).astype(np.uint8)).resize((power.shape[1] * zoom, tall), Image.BILINEAR).convert("RGB")
    page = Image.new("RGB", (max(image.width, 200), tall + 34), "black"); page.paste(image, (0, 34)); draw = ImageDraw.Draw(page)
    draw.text((4, 2), name, fill="orange")
    for sound, kind, a, b in spans:
        if b <= a: continue
        x = a * RATE / HOP * zoom
        draw.line([(x, 16), (x, page.height)], fill="cyan" if kind != "burst" else "gray")
        draw.text((x + 3, 18), sound.lower() if sound and kind != "burst" else "", fill="white")
    page.save(Path(folder) / f"{name}.png")


def timing(name):
    """The sounds of a finished clip, by word."""
    _, power, level, hiss, voiced, change = listen(OUT / f"{name}.mp3")
    return align([w.split() for w in LINES[name][1].split("|")], level, hiss, voiced, change), power, level


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    said = dict(re.findall(r'(\w+): "([^"]+)"', (ROOT / "packages/character/src/personality.ts").read_text(encoding="utf-8")))
    rows = []
    for name, (pieces, _) in LINES.items():
        if name not in said: raise SystemExit(f"{name} is not one of his lines")
        path = OUT / f"{name}.mp3"
        cut(pieces, path)
        spans, power, level = timing(name)
        track, long = mouth(spans, level), len(level) * HOP / RATE
        rows.append(f'  {name}: {{ duration: {long:.3f}, visemes: {json.dumps(track, separators=(",", ":"))} }},')
        if len(sys.argv) > 1: picture(name, power, spans, sys.argv[1])
        print(f"{name:10} {long:.2f} s  {path.stat().st_size / 1024:.0f} KB  " + " ".join(f"{s.lower()}{a:.2f}" for s, k, a, b in spans if s and k != "burst"))
    DATA.write_text("// Written by scripts/character/voice.py. Do not edit.\n"
                    'import type { Viseme } from "./contract.ts";\nimport type { LineId } from "./personality.ts";\n\n'
                    "/** The lines he has a recording for, as [seconds, mouth shape, weight]. */\n"
                    "export const VOICE: { readonly [L in LineId]?: { duration: number; visemes: readonly (readonly [number, Viseme, number])[] } } = {\n" + "\n".join(rows) + "\n};\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
