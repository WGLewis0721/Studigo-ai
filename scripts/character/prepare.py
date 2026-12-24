"""Reads the approved base mesh, makes it symmetric about x = 0 and samples the front of the head.

Writes apose.npz (the mesh as delivered), apose.jpg (its texture), weld.npz (the
centred, welded mesh) and mapR/mapC (radius and colour by azimuth and elevation).
"""
import sys

import numpy as np
from PIL import Image
from scipy.optimize import least_squares
from scipy.spatial import cKDTree

from common import accessor, read_glb, to_map

source, work = sys.argv[1:3]
doc, blob = read_glb(source)
prim = next(m for m in doc["meshes"])["primitives"][0]
mesh = {k: accessor(doc, blob, v) for k, v in prim["attributes"].items()}
F = accessor(doc, blob, prim["indices"]).reshape(-1, 3).astype(int)
skin = doc["skins"][0]
names = np.array([doc["nodes"][j]["name"] for j in skin["joints"]])
np.savez(f"{work}/apose.npz", F=F.astype("u2"), names=names, **mesh)
image = doc["bufferViews"][doc["images"][0]["bufferView"]]
start = image.get("byteOffset", 0)
open(f"{work}/apose.jpg", "wb").write(blob[start : start + image["byteLength"]])

P, uv = mesh["POSITION"].astype(float), mesh["TEXCOORD_0"].astype(float)[F]
V, inv = np.unique(P.round(5), axis=0, return_inverse=True)
inv = inv.ravel()
f = inv[F]

# --- turn and shift the head until it matches its own mirror image ------------
head, pivot = V[V[:, 1] > 1.03], np.array([0.05, 1.2, 0.4])


def turned(p, x):
    yaw, roll, shift = p
    cy, sy, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(roll), np.sin(roll)
    r = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    return (x - pivot) @ r.T + [shift, 0, 0]


def lopsided(p):
    y = turned(p, head)
    return np.tanh(cKDTree(y).query(y * [-1, 1, 1])[0] / 0.02) * 0.02


best = min((least_squares(lopsided, [y, 0, 0], diff_step=1e-3) for y in (-0.03, 0, 0.03)), key=lambda r: r.cost)
print("mean mirror error", np.abs(lopsided(best.x)).mean().round(5))
V = turned(best.x, V) + [0, 1.2, 0.4]
np.savez(f"{work}/weld.npz", W=V, f=f, uv=uv, inv=inv)

# --- sample the head as seen from its centre ----------------------------------
W, H, PX, A0, E1 = 1600, 1050, 0.002, -1.6, 1.0
tex = np.asarray(Image.open(f"{work}/apose.jpg").convert("RGB")).astype(np.float32) / 255
S = tex.shape[0]
m = to_map(V)
grid = np.c_[(m[:, 0] - A0) / PX - 0.5, (E1 - m[:, 1]) / PX - 0.5]
R, C = np.zeros((H, W), np.float32), np.zeros((H, W, 3), np.float32)
span = np.ptp(m[f][:, :, 0], axis=1)
for t in np.where(span < 1.5)[0]:
    a, b, c = grid[f[t]]
    lo, hi = np.floor(np.minimum(np.minimum(a, b), c)).astype(int), np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
    x0, y0, x1, y1 = max(lo[0], 0), max(lo[1], 0), min(hi[0], W - 1), min(hi[1], H - 1)
    if x0 > x1 or y0 > y1:
        continue
    det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if not det:
        continue
    x, y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
    u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det
    v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / det
    k = np.stack([1 - u - v, u, v], -1)
    on = (k > -1e-6).all(-1)
    if not on.any():
        continue
    k, x, y = k[on], x[on], y[on]
    r = np.linalg.norm(k @ V[f[t]] - [0, 1.17, 0.25], axis=1)
    out = r > R[y, x]
    k, x, y = k[out], x[out], y[out]
    q = np.clip(k @ uv[t] * S - 0.5, 0, S - 1.001)
    i = q.astype(int)
    fr = (q - i)[:, :, None]
    p = lambda dx, dy: tex[i[:, 1] + dy, i[:, 0] + dx]
    R[y, x] = r[out]
    C[y, x] = (p(0, 0) * (1 - fr[:, 0]) + p(1, 0) * fr[:, 0]) * (1 - fr[:, 1]) + (p(0, 1) * (1 - fr[:, 0]) + p(1, 1) * fr[:, 0]) * fr[:, 1]
R.tofile(f"{work}/mapR.f32")
C.tofile(f"{work}/mapC.f32")
print("head map filled", (R > 0).mean().round(3))
