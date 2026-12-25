"""Skeleton and skin weights for the trimmed body mesh.

Starts from the automatic biped weights that came with the base mesh, then adds
what a dragon needs: a tail chain, a flame, and fins that move on their own.
"""
import json
import sys

import numpy as np
import scipy.sparse as sp
import scipy.sparse.csgraph as cg
from PIL import Image
from scipy.spatial import cKDTree

from common import smooth

work = sys.argv[1]
weld, face, src = np.load(f"{work}/weld.npz"), np.load(f"{work}/face.npz", allow_pickle=True), np.load(f"{work}/apose.npz", allow_pickle=True)
W, f, uv, inv = weld["W"], weld["f"], weld["uv"], weld["inv"]
names = [str(x) for x in src["names"]]

BONES = [
    ("root", None, (0, 0, .28)), ("hips", "root", (0, .46, .29)), ("belly", "hips", (0, .60, .30)), ("chest", "belly", (0, .76, .29)), ("neck", "chest", (0, .95, .27)), ("head", "neck", (0, 1.05, .25)),
    ("armL", "chest", (.185, .87, .265)), ("foreL", "armL", (.392, .778, .31)), ("handL", "foreL", (.56, .687, .348)),
    ("armR", "chest", (-.185, .87, .265)), ("foreR", "armR", (-.392, .778, .31)), ("handR", "foreR", (-.56, .687, .348)),
    ("legL", "hips", (.14, .42, .34)), ("shinL", "legL", (.29, .25, .40)), ("footL", "shinL", (.29, .085, .32)),
    ("legR", "hips", (-.14, .42, .34)), ("shinR", "legR", (-.29, .25, .40)), ("footR", "shinR", (-.29, .085, .32)),
    ("tail1", "hips", (-.03, .24, .04)), ("tail2", "tail1", (-.16, .15, -.26)), ("tail3", "tail2", (-.36, .22, -.43)), ("tail4", "tail3", (-.49, .37, -.53)), ("tail5", "tail4", (-.525, .54, -.56)), ("flame", "tail5", (-.60, .69, -.625)),
    ("finTopL", "head", (.20, 1.33, .24)), ("finTopR", "head", (-.20, 1.33, .24)), ("finMidL", "head", (.235, 1.215, .25)), ("finMidR", "head", (-.235, 1.215, .25)), ("finLowL", "head", (.225, 1.09, .27)), ("finLowR", "head", (-.225, 1.09, .27)), ("crest", "head", (0, 1.41, .33)),
    ("indexL", "handL", (.607, .612, .405)), ("indexTipL", "indexL", (.627, .580, .418)), ("middleL", "handL", (.643, .606, .361)), ("middleTipL", "middleL", (.658, .562, .360)),
    ("ringL", "handL", (.628, .610, .308)), ("ringTipL", "ringL", (.634, .575, .300)), ("thumbL", "handL", (.545, .628, .424)), ("thumbTipL", "thumbL", (.535, .594, .452)),
    ("indexR", "handR", (-.572, .612, .402)), ("indexTipR", "indexR", (-.596, .575, .418)), ("middleR", "handR", (-.614, .604, .358)), ("middleTipR", "middleR", (-.628, .562, .356)),
    ("ringR", "handR", (-.594, .610, .303)), ("ringTipR", "ringR", (-.605, .573, .297)), ("thumbR", "handR", (-.522, .627, .420)), ("thumbTipR", "thumbR", (-.510, .592, .447)),
]
# the furthest point of every finger, found by walking away from the wrist
TIPS = {
    "L": dict(index=(.649, .545, .423), middle=(.671, .520, .356), ring=(.616, .552, .289), thumb=(.524, .568, .468)),
    "R": dict(index=(-.576, .565, .428), middle=(-.642, .521, .345), ring=(-.595, .548, .285), thumb=(-.487, .578, .448)),
}
ID = {b[0]: i for i, b in enumerate(BONES)}
MAP = dict(Hips="hips", Spine02="belly", Spine01="chest", Spine="chest", neck="neck", Head="head", head_end="head", headfront="head", LeftShoulder="chest", RightShoulder="chest", LeftArm="armL", LeftForeArm="foreL", LeftHand="handL", RightArm="armR", RightForeArm="foreR", RightHand="handR",
           LeftUpLeg="legL", LeftLeg="shinL", LeftFoot="footL", LeftToeBase="footL", RightUpLeg="legR", RightLeg="shinR", RightFoot="footR", RightToeBase="footR")

w = np.zeros((len(W), len(BONES)))
J, S = src["JOINTS_0"].astype(int), src["WEIGHTS_0"].astype(float)
raw = np.zeros((len(J), len(BONES)))
lut = np.array([ID[MAP[n]] for n in names])
for k in range(4):
    np.add.at(raw, (np.arange(len(J)), lut[J[:, k]]), S[:, k])
np.add.at(w, inv, raw)
w /= w.sum(1, keepdims=True)

edges = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
length = np.linalg.norm(W[edges[:, 0]] - W[edges[:, 1]], axis=1)
G = sp.coo_matrix((length, (edges[:, 0], edges[:, 1])), shape=(len(W),) * 2).tocsr()
tip = np.where((W[:, 0] < -.4) & (W[:, 2] < -.4))[0]
tip = tip[W[tip][:, 1].argmax()]
D = cg.dijkstra(G, directed=False, indices=tip)

# --- tail, by distance from the flame -----------------------------------------
stops = [("flame", .16), ("flame", .27), ("tail5", .42), ("tail4", .60), ("tail3", .82), ("tail2", 1.08), ("tail1", 1.32), ("hips", 1.52)]
chain = np.zeros_like(w)
for (a, da), (b, db) in zip(stops[:-1], stops[1:]):
    k = (D >= da) & (D < db)
    t = smooth(0, 1, (D[k] - da) / (db - da))
    chain[k, ID[a]] += 1 - t
    chain[k, ID[b]] += t
chain[D < .16, ID["flame"]] = 1
on = np.where(D < 1.52, 1 - smooth(1.2, 1.52, D), 0)[:, None]
low = (W[:, 2] < .12) & (W[:, 1] < .5) & (D < 1.6)
on = np.where((D < 1.2)[:, None], 1.0, on * low[:, None])
w = w * (1 - on) + chain * on

# --- head, neck and collar ------------------------------------------------------
im = np.asarray(Image.open(f"{work}/apose.jpg").convert("RGB")) / 255.0
px = (np.clip(uv, 0, .99999) * im.shape[0]).astype(int)
fc = im[px[..., 1], px[..., 0]].mean(1)
teal = (fc[:, 1] > fc[:, 0] * 1.1) | ((fc.max(1) < .55) & (W[f].mean(1)[:, 1] < 1.02) & (W[f].mean(1)[:, 1] > .5))
cloth = np.zeros(len(W), bool)
cloth[f[teal]] = True
core = np.hypot(W[:, 0], W[:, 2] - .27) < .55
top = (W[:, 1] > .9) & core & ~cloth
h = smooth(.945, 1.005, W[:, 1])[:, None]
nk = np.zeros_like(w); nk[:, ID["neck"]] = 1
hd = np.zeros_like(w); hd[:, ID["head"]] = 1
a = smooth(.9, .95, W[:, 1])[:, None]
w = np.where(top[:, None], (w * (1 - a) + nk * a) * (1 - h) + hd * h, w)
w = np.where(((W[:, 1] > 1.03) & ~cloth)[:, None], hd, w)
up = cloth & (W[:, 1] > .72)
w[up] = w[up] * 0
w[up, ID["chest"]] = 1
sleeve = cloth & (W[:, 1] > .72)
arm = smooth(.17, .27, np.abs(W[:, 0])) * .55
for s, n in ((1, "armL"), (-1, "armR")):
    k = sleeve & (W[:, 0] * s > 0) & (W[:, 1] > .8)
    w[k, ID[n]] = arm[k]; w[k, ID["chest"]] = 1 - arm[k]

# --- fins -------------------------------------------------------------------------
cen = W[f].mean(1)
fin = (fc[:, 2] > .36) & (fc[:, 1] > .42) & (fc[:, 1] / fc[:, 0] > .68) & (cen[:, 1] > 1.02) & ~((np.abs(cen[:, 0]) < .12) & (cen[:, 1] < 1.08)) & (cen[:, 2] < .48)
fin |= (fc.max(1) < .75) & (fc[:, 1] / fc[:, 0] > .55) & (cen[:, 1] > 1.05) & (cen[:, 2] < .4)
ff = f[fin]
e = np.vstack([ff[:, [0, 1]], ff[:, [1, 2]]])
_, lab = cg.connected_components(sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(W),) * 2), directed=False)
isfin = np.zeros(len(W), bool); isfin[ff] = True
skull = cKDTree(W[(W[:, 1] > 1.03) & ~isfin])
away = skull.query(W)[0]
for l in np.unique(lab[isfin]):
    m = isfin & (lab == l)
    if m.sum() < 60:
        continue
    c, s = W[m].mean(0), "L" if W[m].mean(0)[0] > 0 else "R"
    grow = smooth(.0, .13, away[m])
    w[m] = 0
    if abs(c[0]) < .08:
        w[m, ID["crest"]] = grow * .9
    elif c[1] < 1.15:
        w[m, ID["finLow" + s]] = smooth(.0, .07, away[m])
    else:
        a = np.arctan2(W[m, 1] - 1.24, np.abs(W[m, 0]) - .15)
        t = smooth(.45, .75, a)
        w[m, ID["finTop" + s]] = grow * t
        w[m, ID["finMid" + s]] = grow * (1 - t)
    w[m, ID["head"]] = 1 - w[m].sum(1)

# The automatic weights tie the tail base and the middle of his underside to the legs, so a step dragged them along.
LEGS = [ID[n + s] for n in ("leg", "shin", "foot") for s in "LR"]
keep = smooth(.06, .2, W[:, 2]) * smooth(.03, .13, np.abs(W[:, 0]))
loose = w[:, LEGS].sum(1) * (1 - keep)
w[:, LEGS] *= keep[:, None]
w[:, ID["hips"]] += loose

# even out the automatic weights
A = sp.coo_matrix((np.ones(len(edges)), (edges[:, 0], edges[:, 1])), shape=(len(W),) * 2).tocsr()
A = A + A.T
A = sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
hold = (W[:, 1] > .97)
for _ in range(6):
    w2 = .5 * w + .5 * (A @ w)
    w = np.where(hold[:, None] & ~isfin[:, None], w, w2)

# --- fingers, by distance from each tip -------------------------------------------
for side, tips in TIPS.items():
    mine = np.flatnonzero((W[:, 0] * (1 if side == "L" else -1) > .40) & (W[:, 1] > .42) & (W[:, 1] < .95) & (W[:, 2] > .1))
    start = [mine[np.linalg.norm(W[mine] - p, axis=1).argmin()] for p in tips.values()]
    far = cg.dijkstra(G, directed=False, indices=start)[:, mine]
    part = np.zeros((len(mine), len(BONES)))
    for i, name in enumerate(tips):
        rival = np.delete(far, i, 0).min(0)
        on = (1 - smooth(.055, .105, far[i])) * smooth(-.004, .034, rival - far[i])
        end = 1 - smooth(.026, .058, far[i])
        part[:, ID[name + "Tip" + side]] += on * end
        part[:, ID[name + side]] += on * (1 - end)
    held = part.sum(1, keepdims=True)
    part /= np.maximum(held, 1)
    w[mine] = w[mine] * (1 - np.minimum(held, 1)) + part

# --- carry to the trimmed body, four influences each ------------------------------
bv = face["body_v"]
out = np.zeros((len(bv), len(BONES)))
out[: len(W)] = w
out[len(W):, ID["head"]] = 1
idx = np.argsort(-out, 1)[:, :4]
val = np.take_along_axis(out, idx, 1)
val /= val.sum(1, keepdims=True)
np.savez(f"{work}/rig.npz", joints=idx.astype("u2"), weights=val.astype("f4"))
json.dump([{"name": n, "parent": -1 if p is None else ID[p], "at": list(map(float, x))} for n, p, x in BONES], open(f"{work}/bones.json", "w"))
print("bones", len(BONES), "influences ok", np.isfinite(val).all())
