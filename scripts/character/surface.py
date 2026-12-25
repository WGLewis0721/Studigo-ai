"""Makes his two pictures: colour, and relief (height, roughness, metal).

The picture that came with the base mesh bleeds one material into the next. Here
every point is told apart as skin, cream, cloth, gold thread or dark edging, by
its colour and by what its neighbours on the body are, not on the picture. Edges
come out clean, and each material gets relief of its own. The painted embroidery
is taken off the vest here. embroidery.py sews it back on, sharp at any size.
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

from common import smooth

work = sys.argv[1]
body, bones = np.load(f"{work}/body.npz"), json.load(open(f"{work}/bones.json"))
V, F, UV, normal = body["v"], body["f"], body["uv"].reshape(-1, 3, 2), body["normal"]
names = [b["name"] for b in bones]
px = np.asarray(Image.open(f"{work}/apose.jpg").convert("RGB")).astype("f4")
S = len(px)
SKIN, CREAM, CLOTH, GOLD, DARK, FLAME = range(6)


def held(*starts):
    """How much of each vertex belongs to bones whose names start like these."""
    who = [i for i, n in enumerate(names) if n.startswith(starts)]
    return (np.isin(body["joints"], who) * body["weights"]).sum(1)


spot = f"{work}/texels.npz"
part = np.c_[held("flame"), held("arm", "fore", "hand", "index", "middle", "ring", "thumb"), held("leg", "shin", "foot"), held("tail"), held("fin", "crest"), held("head", "neck")].astype("f4")

# --- where each point of the picture is on his body ------------------------------------
place, turn, region, covered = np.zeros((S, S, 3), "f4"), np.zeros((S, S, 3), "f4"), np.zeros((S, S, part.shape[1]), "f4"), np.zeros((S, S), bool)
fresh = not os.path.exists(spot) or os.path.getmtime(spot) < os.path.getmtime(f"{work}/body.npz")
if not fresh:
    kept = np.load(spot)
    place, turn, region, covered = kept["place"], kept["turn"], kept["region"], kept["covered"]
corner = UV * S - 0.5
low, high = np.maximum(np.floor(corner.min(1)).astype(int), 0), np.minimum(np.ceil(corner.max(1)).astype(int) + 1, S)
for t in range(len(F) if fresh else 0):
    uv, a, b = corner[t], low[t], high[t]
    e1, e2 = uv[1] - uv[0], uv[2] - uv[0]
    det = e1[0] * e2[1] - e1[1] * e2[0]
    if abs(det) < 1e-9 or (b <= a).any():
        continue
    x, y = np.meshgrid(np.arange(a[0], b[0]), np.arange(a[1], b[1]))
    p, q = x - uv[0, 0], y - uv[0, 1]
    s, r = (p * e2[1] - q * e2[0]) / det, (q * e1[0] - p * e1[1]) / det
    slack = 0.6 / max(1.0, abs(det) ** 0.5)
    ok = (s > -slack) & (r > -slack) & (s + r < 1 + slack)
    y, x, k = y[ok], x[ok], np.stack([1 - s - r, s, r], -1)[ok].astype("f4")
    place[y, x], turn[y, x], region[y, x], covered[y, x] = k @ V[F[t]], k @ normal[F[t]], k @ part[F[t]], True
if fresh:
    np.savez(spot, place=place, turn=turn, region=region, covered=covered)
print("covered", covered.mean().round(3), flush=True)
flame, arm, leg, tail, fin, head = np.moveaxis(region, -1, 0)
side = np.abs(place[..., 0])

# --- what each point is made of -------------------------------------------------------
r, g, b = np.moveaxis(px, -1, 0) / 255
light = 0.3 * r + 0.6 * g + 0.1 * b
kind = np.full((S, S), -1, np.int8)
at = np.flatnonzero(covered & (flame <= 0.3))
rng = np.random.default_rng(5)
point = np.c_[place.reshape(-1, 3), turn.reshape(-1, 3) * 0.012]
kind[(r > 1.62 * g) & (r > 0.42)] = SKIN
kind[(r < 1.42 * g) & (r >= g) & (b > 0.6 * r) & (light > 0.52)] = CREAM
kind[(light < 0.56) & (r < 1.62 * g) & (r > 1.08 * g) & (fin > 0.25)] = DARK
# the vest: wherever most of what is around a point is teal, whatever is sewn or smeared on it there
trunk = np.flatnonzero(covered.reshape(-1) & ((place[..., 1] > 0.4) & (place[..., 1] < 1.12) & (side < 0.46) & (fin < 0.3) & (flame < 0.1)).reshape(-1))
teal, other = (b > 1.05 * r).reshape(-1)[trunk], ((kind == SKIN) | ((kind == CREAM) & (light > 0.62))).reshape(-1)[trunk]
some = rng.permutation(len(trunk))[: len(trunk) // 7]
# the way a point faces counts too, or the rim of the vest would spill onto his belly
wide = np.c_[place.reshape(-1, 3), turn.reshape(-1, 3) * 0.02][trunk]
far, near = cKDTree(wide[some]).query(wide, k=40, distance_upper_bound=0.024, workers=-1)
seen = np.isfinite(far)
near, vote = np.where(seen, near, 0), np.where(seen, np.exp(-(np.where(seen, far, 9) ** 2) / (2 * 0.013**2)), 0)
yes, no = (vote * teal[some][near]).sum(1), (vote * other[some][near]).sum(1)
vest = np.zeros(S * S, bool)
vest[trunk[yes > 0.75 * no + 1e-6]] = True
vest = vest.reshape(S, S)
kind[vest] = np.where((r < 0.62 * b) & (g > 1.02 * r), CLOTH, GOLD)[vest]
kind[~vest & (r < 0.95 * g)] = -1
# the painted edge of the vest wanders on and off its rim, so near the rim only the vote counts
kind[~vest & (kind == CLOTH)] = -1
kind[~vest & (kind == GOLD)] = -1
kind[flame > 0.3] = FLAME
kind[~covered] = -1

known = at[kind.reshape(-1)[at] >= 0]
sample = np.sort(rng.choice(known, len(known) // 3, replace=False))
tree = cKDTree(point[sample])
# only points near a change of material need asking
mixed = np.zeros((S, S), bool)
reach = np.ones((9, 9), "u1")
for c in range(5):
    spread = cv2.dilate((kind == c).astype("u1"), reach)
    mixed |= (spread > 0) & (kind != c)
mixed |= (kind < 0) | (kind == GOLD)
ask = at[mixed.reshape(-1)[at]]
far, near = tree.query(point[ask], k=40, distance_upper_bound=0.013, workers=-1)
seen = np.isfinite(far)
near = np.where(seen, near, 0)
weight = np.where(seen, np.exp(-(np.where(seen, far, 9) ** 2) / (2 * 0.0042**2)), 0)
label, colour = kind.reshape(-1)[sample][near], px.reshape(-1, 3)[sample][near]
# cloth under old embroidery has no clean cloth close by, so it looks further
bare = kind.reshape(-1)[sample] == CLOTH
sewn = np.flatnonzero(kind.reshape(-1)[ask] == GOLD)
share, tint = np.zeros((len(ask), 5), "f4"), np.zeros((len(ask), 5, 3), "f4")
for c in range(5):
    k = weight * (label == c)
    share[:, c] = k.sum(1)
    tint[:, c] = (colour * k[..., None]).sum(1) / np.maximum(share[:, c], 1e-6)[:, None]
share[:, CLOTH] += share[:, GOLD]
share[:, GOLD] = 0
far, near = cKDTree(point[sample[bare]]).query(point[ask], k=24, distance_upper_bound=0.05, workers=-1)
seen = np.isfinite(far)
weight = np.where(seen, np.exp(-(np.where(seen, far, 9) ** 2) / (2 * 0.012**2)), 0)
tint[:, CLOTH] = (px.reshape(-1, 3)[sample[bare]][np.where(seen, near, 0)] * weight[..., None]).sum(1) / np.maximum(weight.sum(1), 1e-9)[:, None]
sure = share.sum(1) > 1e-4
# dyed cloth is one even colour. Its shadows come from the light, not from the picture
even = np.c_[place.reshape(-1, 3), turn.reshape(-1, 3) * 0.05]
few = rng.permutation(sample[bare])[:9000]
wool = np.flatnonzero((kind.reshape(-1) == CLOTH) | (kind.reshape(-1) == GOLD))
far, near = cKDTree(even[few]).query(even[wool], k=48, distance_upper_bound=0.09, workers=-1)
seen = np.isfinite(far)
weight = np.where(seen, np.exp(-(np.where(seen, far, 9) ** 2) / (2 * 0.028**2)), 0)
dyed = (px.reshape(-1, 3)[few][np.where(seen, near, 0)] * weight[..., None]).sum(1) / np.maximum(weight.sum(1), 1e-9)[:, None]
dye = px.reshape(-1, 3).copy()
dye[wool] = np.where(weight.sum(1, keepdims=True) > 1e-6, dyed, dye[wool])
tint[:, CLOTH] = np.where(np.isin(ask, wool)[:, None], dye[ask], tint[:, CLOTH])
px.reshape(-1, 3)[wool] = dye[wool]
share /= np.maximum(share.sum(1, keepdims=True), 1e-6)
sharp = share**5
sharp /= np.maximum(sharp.sum(1, keepdims=True), 1e-9)
flat = px.reshape(-1, 3)
flat[ask[sure]] = (tint * sharp[..., None]).sum(1)[sure]
amount = np.zeros((S * S, 6), "f4")
whole = at[kind.reshape(-1)[at] >= 0]
amount[whole, kind.reshape(-1)[whole]] = 1
amount[ask[sure]] = np.c_[sharp, np.zeros(len(sharp))][sure]
amount = amount.reshape(S, S, 6)
skin, cream, cloth, _, dark = [amount[..., c] for c in range(5)]
print("points asked", len(ask), "embroidery taken off", len(sewn), flush=True)
np.savez(f"{work}/cloth.npz", place=place[cloth > 0.5], turn=turn[cloth > 0.5])


# --- pattern, measured on the body so it never shows a seam ----------------------------
def noise(p, seed):
    """Smooth noise between -1 and 1."""
    i = np.floor(p).astype(np.int64)
    f = p - i
    f = f * f * (3 - 2 * f)
    out = 0
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
        n = (i + o) @ np.array([374761393, 668265263, 2147483647 // 7]) + seed * 1013
        n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
        out = out + np.prod(np.where(o, f, 1 - f), -1) * (n / 0xFFFFFFFF * 2 - 1)
    return out.astype("f4")


pts = place.reshape(-1, 3)[at]
field = lambda values: (lambda o: (o.__setitem__(at, values), o.reshape(S, S))[1])(np.zeros(S * S, "f4"))
cloud = field(0.6 * noise(pts * 9, 1) + 0.4 * noise(pts * 21, 2))
fine = field(noise(pts * 90, 3))

# --- colour ------------------------------------------------------------------------------
calm = cv2.bilateralFilter(px, 9, 36, 5)
much = (skin * (1 - smooth(0.2, 0.7, head)) * (1 - 0.7 * smooth(0.3, 0.7, tail)))[..., None]
px = px * (1 - much) + calm * much
own = 1 - smooth(0.15, 0.6, head)  # the face patch has to match along its border
px *= 1 + (skin * own * (0.045 * cloud + 0.02 * fine))[..., None]
px[..., 1:] *= 1 - (skin * own * 0.035 * np.clip(cloud, 0, 1))[..., None]
rib = light - cv2.GaussianBlur(np.where(covered, light, 0), (0, 0), 7) / np.maximum(cv2.GaussianBlur(covered.astype("f4"), (0, 0), 7), 1e-3)
rib *= covered
px *= 1 + (cream * np.clip(rib * 1.1, -0.16, 0.08))[..., None]
for s in (1, -1):
    hand, down = np.array(bones[names.index("handL" if s > 0 else "handR")]["at"]), np.array([-0.44 * s, -0.89, -0.19])
    d = place - (hand + np.array([0.036 * s, -0.036, 0.018]))
    d = d - (d @ down)[..., None] * down
    pad = ((1 - smooth(0.024, 0.0285, np.linalg.norm(d, axis=-1))) * smooth(0.25, 0.5, turn @ down) * (arm > 0.3) * (place[..., 0] * s > 0.4))[..., None]
    px = px * (1 - pad) + np.array([236.0, 206, 164]) * pad

# his armpits were never painted. An arm that reaches across him shows them, and they are skin like the rest of the arm
wrist = np.min([np.linalg.norm(place - np.array(bones[names.index(h)]["at"]), axis=-1) for h in ("handL", "handR")], axis=0)
bald = ((cream + dark) * smooth(0.12, 0.35, arm) * smooth(0.12, 0.16, wrist))[..., None]
tone = np.median(px[(skin > 0.9) & (arm > 0.6) & (wrist > 0.16)], axis=0)
px = px * (1 - bald) + tone * bald
skin, cream, dark = skin + (cream + dark) * bald[..., 0], cream * (1 - bald[..., 0]), dark * (1 - bald[..., 0])
print("armpits painted", int((bald > 0.5).sum()), "points in", tone.round())

# the rims of his fins are warm, as in the approved drawings. Dark ones beside an eye look like lashes
rim = (dark * smooth(0.15, 0.4, fin))[..., None]
px = px * (1 - rim) + np.array([205.0, 112, 62]) * np.clip(light / 0.32, 0.8, 1.2)[..., None] * rim

# --- relief: height, roughness, metal. The last two are where glTF keeps them ---------------
claw = cream * smooth(0.3, 0.7, arm + leg)
height = 0.5 + (cream * (1 - claw)) * np.clip(rib * 3.2, -0.4, 0.3) + tail * skin * np.clip(rib * 2.6, -0.4, 0.3)
rough = 0.52 * skin + 0.6 * cream + 0.92 * cloth + 0.7 * dark - 0.34 * claw + 0.07 * cloud * skin
relief = np.stack([np.clip(height, 0, 1), np.clip(rough, 0, 1), np.zeros((S, S), "f4")], -1) * 255

fill = distance_transform_edt(~covered, return_distances=False, return_indices=True)
for name, picture in (("colour", px), ("relief", relief)):
    Image.fromarray(picture[fill[0], fill[1]].round().clip(0, 255).astype("u1")).save(f"{work}/{name}.png", compress_level=1)
