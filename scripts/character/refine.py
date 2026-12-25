"""Rounds his arms, hands, legs and fins.

The base mesh spends few triangles there, so their outlines had corners and their
shading had patches. Long edges are split and each new point is lifted onto the
curve that the surrounding surface describes. The head keeps its points, because
the face patch is sewn to them.
"""
import json
import sys

import numpy as np
import scipy.sparse as sp

from common import smooth, vertex_normals

work = sys.argv[1]
face, rig, bones = np.load(f"{work}/face.npz", allow_pickle=True), np.load(f"{work}/rig.npz"), json.load(open(f"{work}/bones.json"))
ID = {b["name"]: i for i, b in enumerate(bones)}
V, F, UV = face["body_v"].astype(float), face["body_f"].astype(int), face["body_uv"].reshape(-1, 3, 2).astype(float)
N0 = np.load(f"{work}/normals.npz")["body"]
Wt = np.zeros((len(V), len(bones)))
np.put_along_axis(Wt, rig["joints"].astype(int), rig["weights"].astype(float), 1)
first = len(V)
near_face = np.zeros(len(V), bool)
near_face[face["border_body"]] = True
near_face[F[near_face[F].any(1)]] = True

FINGERS = [ID[n + t + s] for n in ("index", "middle", "ring", "thumb") for t in ("", "Tip") for s in "LR"]
HAND = [ID["handL"], ID["handR"], *FINGERS]
LIMB = [ID[n + s] for n in ("arm", "fore", "leg", "shin", "foot") for s in "LR"] + HAND
FIN = [ID[n + s] for n in ("finTop", "finMid", "finLow") for s in "LR"] + [ID["crest"]]


def split(limit):
    """Cuts every edge longer than its limit, and joins the pieces so no gap can open."""
    global V, F, UV, Wt, near_face
    n = vertex_normals(V, F)
    e = np.sort(np.stack([F, np.roll(F, -1, 1)], -1), -1).reshape(-1, 2)
    edge, first_at, which, uses = np.unique(e, axis=0, return_index=True, return_inverse=True, return_counts=True)
    which = which.reshape(-1, 3)
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
    total = np.zeros((len(edge), 3))
    np.add.at(total, which.ravel(), np.repeat(fn, 3, 0))
    sharp = (uses != 2) | (np.linalg.norm(total, axis=1) < 2 * np.cos(np.radians(38)))
    a, b = edge.T
    length = np.linalg.norm(V[a] - V[b], axis=1)
    cut = (length > np.minimum(limit[a], limit[b])) & ~(near_face[a] | near_face[b])
    mid = (V[a] + V[b]) / 2
    lift = ((V[a] - mid) * n[a]).sum(1)[:, None] * n[a] + ((V[b] - mid) * n[b]).sum(1)[:, None] * n[b]
    mid = mid + np.where(sharp[:, None], 0, 0.375 * lift)
    name = np.full(len(edge), -1)
    name[cut] = len(V) + np.arange(cut.sum())
    tri, uv = [], []
    m = name[which]
    count = (m >= 0).sum(1)
    keep = count == 0
    tri.append(F[keep]); uv.append(UV[keep])

    def corners(rows, turn):
        """Triangles turned so the interesting edge comes first: points 0 1 2, middles 01 12 20."""
        o = (turn[:, None] + np.arange(3)) % 3
        p, q, t = np.take_along_axis(F[rows], o, 1), np.take_along_axis(m[rows], o, 1), np.take_along_axis(UV[rows], o[..., None], 1)
        return [p[:, 0], p[:, 1], p[:, 2], q[:, 0], q[:, 1], q[:, 2]], [t[:, 0], t[:, 1], t[:, 2], (t[:, 0] + t[:, 1]) / 2, (t[:, 1] + t[:, 2]) / 2, (t[:, 2] + t[:, 0]) / 2]

    for k, pieces in ((1, ((0, 3, 2), (3, 1, 2))), (2, ((3, 1, 4), (0, 3, 4), (0, 4, 2))), (3, ((0, 3, 5), (3, 1, 4), (5, 4, 2), (3, 4, 5)))):
        rows = np.flatnonzero(count == k)
        have = m[rows] >= 0
        turn = have.argmax(1) if k == 1 else (np.where(have[:, 0] & have[:, 1], 0, np.where(have[:, 1] & have[:, 2], 1, 2)) if k == 2 else np.zeros(len(rows), int))
        p, t = corners(rows, turn)
        for piece in pieces:
            tri.append(np.stack([p[i] for i in piece], 1)); uv.append(np.stack([t[i] for i in piece], 1))
    V, F, UV = np.vstack([V, mid[cut]]), np.vstack(tri), np.vstack(uv)
    Wt = np.vstack([Wt, (Wt[a[cut]] + Wt[b[cut]]) / 2])
    near_face = np.r_[near_face, np.zeros(cut.sum(), bool)]


share = lambda who: Wt[:, who].sum(1)
for hand, limb, fin in ((.014, .034, .05), (.012, .03, .05)):
    limit = np.full(len(V), 9.0)
    limit = np.where(share(FIN) > .3, fin, limit)
    limit = np.where(share(LIMB) > .25, limb, limit)
    limit = np.where(share(HAND) > .4, hand, limit)
    split(limit)

# take out the lumps, without letting anything shrink
e = np.unique(np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0)
A = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(V),) * 2).tocsr()
A = A + A.T
A = sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
free = smooth(.35, .8, share(LIMB)) * ~near_face
for _ in range(5):
    for step in (.5, -.52):
        V = V + step * free[:, None] * (A @ V - V)

normal = vertex_normals(V, F)
for _ in range(2):
    soft = A @ normal
    normal = normal + .5 * free[:, None] * (soft - normal)
normal /= np.linalg.norm(normal, axis=1, keepdims=True) + 1e-12
same = np.arange(len(V)) < first
same[:first] &= (share(LIMB)[:first] < .05) & (share(FIN)[:first] < .05)
normal[same] = N0[same[:first]]

idx = np.argsort(-Wt, 1)[:, :4]
val = np.take_along_axis(Wt, idx, 1)
val /= val.sum(1, keepdims=True)
np.savez(f"{work}/body.npz", v=V, f=F, uv=UV.reshape(-1, 2), normal=normal, joints=idx.astype("u2"), weights=val.astype("f4"))
for name, who in (("hands", HAND), ("limbs", LIMB), ("fins", FIN)):
    print(name, (share(who)[F].mean(1) > .5).sum(), "triangles")
print("points", first, "to", len(V), "triangles", len(face["body_f"]), "to", len(F))
