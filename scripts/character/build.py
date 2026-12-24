"""Rebuilds Studigo's shipped character files from the approved base mesh.

    python scripts/character/build.py

Needs numpy, scipy, opencv-python and Pillow. Takes about four minutes.
"""
import pathlib
import subprocess
import sys
import tempfile

here = pathlib.Path(__file__).resolve().parent
root = here.parents[1]
out = root / "apps/web/public/mascot/character"
out.mkdir(parents=True, exist_ok=True)

with tempfile.TemporaryDirectory() as temp:
    work = sys.argv[1] if len(sys.argv) > 1 else temp
    for step in (
        ["prepare.py", root / "assets/character/studigo-base.glb", work],
        ["face_patch.py", work],
        ["face_weights.py", work],
        ["rig.py", work],
        ["refine.py", work],
        ["surface.py", work],
        ["embroidery.py", work],
        ["export.py", work, out],
    ):
        print("--", step[0], flush=True)
        subprocess.run([sys.executable, str(here / step[0]), *map(str, step[1:])], check=True)

# What he wears is fitted to the finished skin, so it comes last.
for piece in ("goggles.py",):
    print("--", piece, flush=True)
    subprocess.run([sys.executable, str(here / piece)], check=True)
