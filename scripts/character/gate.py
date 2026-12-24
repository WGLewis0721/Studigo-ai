"""Builds the face gate contact sheets.

    python gate.py <clips> <tag> <approved frames> <polish-v1 frames> <concern reference> <out>

Each sheet puts the approved frames and the earlier polish-v1 frames beside the
new stills, then shows the first two seconds of the performance in order.
"""
import pathlib
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

clips, tag, approved, polish, concern, out = sys.argv[1:7]
out = pathlib.Path(out)
out.mkdir(parents=True, exist_ok=True)
# frame number and head box in the approved film
FILM = {
    "happiness": [(72, (330, 200, 1010, 880)), (276, (340, 220, 1020, 900))],
    "curiosity": [(60, (400, 220, 1080, 900)), (108, (340, 220, 1020, 900))],
    "excitement": [(249, (340, 0, 1020, 680)), (264, (380, 200, 1060, 880))],
    "concern": [],
    "thoughtfulness": [(205, (440, 200, 1120, 880)), (216, (420, 200, 1100, 880))],
}
S, GAP, TOP = 330, 8, 30
INK, BACK = (243, 230, 212), (27, 29, 34)
font = ImageFont.truetype("georgia.ttf", 17)


def square(im, box=None):
    im = im.convert("RGBA").crop(box) if box else im.convert("RGBA")
    base = Image.new("RGBA", im.size, (58, 61, 69, 255))
    base.alpha_composite(im)
    return base.convert("RGB").resize((S, S), Image.LANCZOS)


for emotion, frames in FILM.items():
    old = [square(Image.open(f"{approved}/f{f:03d}.png"), box) for f, box in frames]
    before = [square(Image.open(f"{polish}/look-{f:04d}.png")) for f, _ in frames]
    if emotion == "concern":
        old, before = [square(Image.open(concern), (45, 0, 345, 300))], []
    new = {v: [square(Image.open(f"{clips}/{tag}-{emotion}-{v}-{t}.png")) for t in ("1.00", "1.40", "2.00")] for v in ("front", "three")}
    rows = [("Approved Studigo", old), ("polish-v1, same moments" if before else "polish-v1 had no concern", before), ("New, front", new["front"]), ("New, three-quarter", new["three"])]
    strip = out / "strip.png"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{clips}/{tag}-{emotion}-front.mp4", "-vf", "select='gte(n,11)*lte(n,65)*not(mod(n-11,3))',scale=148:-1,tile=9x2", "-frames:v", "1", "-fps_mode", "vfr", str(strip)], check=True)
    motion = Image.open(strip).convert("RGB")
    left, right = 2 * S + GAP, 3 * S + 2 * GAP
    W, H = left + right + 4 * GAP, 2 * (S + TOP) + 3 * GAP + TOP + motion.height
    sheet = Image.new("RGB", (W, H), BACK)
    d = ImageDraw.Draw(sheet)
    for k, (label, ims) in enumerate(rows):
        x, y = (GAP if k < 2 else left + 3 * GAP), GAP + (k % 2) * (S + TOP)
        d.text((x + 2, y + 4), label, INK, font)
        for i, im in enumerate(ims):
            sheet.paste(im, (x + i * (S + GAP), y + TOP))
    y = 2 * (S + TOP) + GAP
    d.text((GAP + 2, y + 6), "The first 1.8 seconds, one still every tenth of a second", INK, font)
    sheet.paste(motion, ((W - motion.width) // 2, y + TOP))
    sheet.save(out / f"{emotion}.jpg", quality=88)
    strip.unlink()
    print(emotion, sheet.size)
