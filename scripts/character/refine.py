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
from PIL import Image
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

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
armhole = lambda: (abs(V[:, 0]) > 0.17) & (abs(V[:, 0]) < 0.33) & (V[:, 1] > 0.65) & (V[:, 1] < 0.95) & (V[:, 2] > 0.14) & (V[:, 2] < 0.49)
for hand, limb, fin in ((.014, .034, .05), (.012, .03, .05)):
    limit = np.full(len(V), 9.0)
    limit = np.where(share(FIN) > .3, fin, limit)
    limit = np.where(share(LIMB) > .25, limb, limit)
    limit = np.where(share(HAND) > .4, hand, limit)
    limit = np.where(armhole(), .022, limit)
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

# --- shoulders ----------------------------------------------------------------------------
# The base mesh ran his arm and his vest together, so a raised arm tore the vest and an arm swung forward came
# through it. The arm is cut free where it is a clean tube and closed with a round shoulder inside the vest. The
# vest gets an open armhole with its edge turned in.
def split_at(faces, d):
    """Cuts these faces where d is zero, and gives back d for every point, old and new."""
    global V, F, UV, Wt, near_face
    d = np.where(np.abs(d) < 1e-6, 1e-6, d)
    over = d[F] > 0
    hit = np.flatnonzero(faces & over.any(1) & ~over.all(1))
    made, points, weights, away = {}, [], [], []

    def between(i, j):
        key = (min(i, j), max(i, j))
        t = d[i] / (d[i] - d[j])
        if key not in made:
            made[key] = len(V) + len(points)
            points.append(V[i] + t * (V[j] - V[i])); weights.append(Wt[i] + t * (Wt[j] - Wt[i]))
        return made[key], t

    tri, uv = [], []
    for f in hit:
        o = np.roll(np.arange(3), -int(np.flatnonzero(over[f] == (over[f].sum() == 1))[0]))
        (i, j, k), (ui, uj, uk) = F[f][o], UV[f][o]
        (ij, t), (ik, r) = between(i, j), between(i, k)
        uij, uik = ui + t * (uj - ui), ui + r * (uk - ui)
        tri += [[i, ij, ik], [ij, j, k], [ij, k, ik]]
        uv += [[ui, uij, uik], [uij, uj, uk], [uij, uk, uik]]
    keep = np.ones(len(F), bool); keep[hit] = False
    F, UV = np.vstack([F[keep], np.array(tri)]), np.vstack([UV[keep], np.array(uv)])
    V, Wt = np.vstack([V, np.array(points)]), np.vstack([Wt, np.array(weights)])
    near_face = np.r_[near_face, np.zeros(len(points), bool)]
    return np.r_[d, np.zeros(len(points))]


def rim(faces, wanted):
    """The open edge of these faces that runs through the wanted points, in order."""
    e = np.vstack([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    _, back, uses = np.unique(np.sort(e, 1), axis=0, return_inverse=True, return_counts=True)
    after = {i: j for i, j in e[uses[back.ravel()] == 1] if wanted[i] and wanted[j]}
    best = []
    while after:
        i = next(iter(after)); line = []
        while i in after:
            line.append(i); i = after.pop(i)
        best = max(best, line, key=len)
    return np.array(best)


def rows(loop, rings, weights):
    """Carries a rim on through these rings of points, and closes the end."""
    global V, F, UV, Wt, near_face
    corner = {}
    for f, u in zip(F, UV):
        for i, x in zip(f, u):
            corner.setdefault(i, x)
    n, start = len(loop), len(V)
    tone = np.array([corner[i] for i in loop])
    rings = [*rings, np.repeat(rings[-1].mean(0)[None], n, 0)]
    V, Wt = np.vstack([V, *rings]), np.vstack([Wt, *[weights] * len(rings)])
    near_face = np.r_[near_face, np.zeros(n * len(rings), bool)]
    ids = [loop, *(start + k * n + np.arange(n) for k in range(len(rings)))]
    j = np.arange(n); m = (j + 1) % n
    for a, b in zip(ids[:-1], ids[1:]):
        F = np.vstack([F, np.c_[a[m], a[j], b[j]], np.c_[a[m], b[j], b[m]]])
        # neighbours can lie far apart in the picture, and what lies between them there is not his
        beside = np.where((np.abs(tone[m] - tone[j]).max(1) < .01)[:, None], tone[m], tone[j])
        UV = np.vstack([UV, np.stack([beside, tone[j], tone[j]], 1), np.stack([beside, tone[j], beside], 1)])
    return np.concatenate(ids[1:])


ARM = lambda s: [ID["arm" + s], ID["fore" + s], ID["hand" + s], *(ID[n + t + s] for n in ("index", "middle", "ring", "thumb") for t in ("", "Tip"))]
loops, lining = [], []
for side, s, cut_at, back, floor in ((1, "L", (.318, .747, .313), .208, .664), (-1, "R", (-.295, .743, .298), .172, .662)):
    along, cut_at = np.array([.903 * side, -.396, .165]), np.array(cut_at)
    shoulder, elbow = (np.array(bones[ID[n + s]]["at"]) for n in ("arm", "fore"))
    middle = V[F].mean(1)
    d = split_at((middle[:, 0] * side > .2) & (middle[:, 1] > .63) & (middle[:, 1] < .95), (V - cut_at) @ along)
    middle = V[F].mean(1)
    stop = (middle[:, 0] * side > .2) & (middle[:, 1] > .63) & (middle[:, 1] < .95) & ((middle - cut_at) @ along < 0)
    link = sp.coo_matrix((np.ones(3 * (~stop).sum()), (np.repeat(F[~stop][:, 0], 3), F[~stop].ravel())), shape=(len(V),) * 2)
    part = connected_components(link, directed=False)[1]
    arm = part == part[np.argmax(Wt[:, ID["middleTip" + s]])]
    onarm = arm[F].all(1) & ~stop

    # the armhole
    middle = V[F].mean(1)
    opening = lambda p: np.minimum(p[:, 0] * side - .17 * (p[:, 1] - .67) - back, p[:, 1] - floor)
    here = ~onarm & (middle[:, 0] * side > .14) & (middle[:, 1] > .62) & (middle[:, 1] < .96)
    count = len(F)
    kept_arm = np.sort(F[onarm], 1)
    open_ = split_at(here, opening(V))
    middle = V[F].mean(1)
    known = {tuple(x) for x in kept_arm}
    onarm = np.array([tuple(x) in known for x in np.sort(F, 1)])
    gone = ~onarm & (middle[:, 0] * side > .14) & (middle[:, 1] > .62) & (middle[:, 1] < .96) & (open_[F].sum(1) > 0)
    F, UV, onarm = F[~gone], UV[~gone], onarm[~gone]
    hem = rim(F[~onarm], np.abs(open_) < 2e-6)
    # a tailor's edge, not the edge of a triangle, and fine enough beside it to carry a line of thread
    facing = np.array([side, -.17, 0]) / np.hypot(1, .17)
    centre, up = V[hem].mean(0), np.array([.17 * side, 1, 0]) / np.hypot(1, .17)
    off = V[hem] - centre
    turn = np.arctan2(off @ [0, 0, 1], off @ up)
    waves = np.column_stack([np.ones(len(turn))] + [g(k * turn) for k in (1, 2, 3) for g in (np.cos, np.sin)])
    aim = waves @ np.linalg.lstsq(waves, np.c_[off @ facing, np.linalg.norm(off - (off @ facing)[:, None] * facing, axis=1)], rcond=None)[0]
    aim = centre + aim[:, :1] * facing + aim[:, 1:] * (np.cos(turn)[:, None] * up + np.sin(turn)[:, None] * [0, 0, 1])
    gap, near = cKDTree(V[hem]).query(V)
    vest = np.zeros(len(V), bool); vest[F[~onarm]] = True
    V = V + ((aim - V[hem])[near] * (vest * (1 - smooth(0, .05, gap)))[:, None])
    held_arm = np.zeros(len(V), bool); held_arm[F[onarm]] = True
    for size in (.014, .01):
        gap = cKDTree(V[hem]).query(V)[0]
        split(np.where((gap < .026) & ~np.r_[held_arm, np.zeros(len(V) - len(held_arm), bool)], size, 9.0))
    part = connected_components(sp.coo_matrix((np.ones(3 * len(F)), (np.repeat(F[:, 0], 3), F.ravel())), shape=(len(V),) * 2), directed=False)[1]
    onarm = part[F[:, 0]] == part[np.argmax(Wt[:, ID["middleTip" + s]])]
    hem = rim(F[~onarm], cKDTree(aim).query(V)[0] < .012)
    root = rim(F[onarm], np.abs((V - cut_at) @ along) < 1e-5)
    print("shoulder", s, "arm edge", len(root), "armhole", len(hem), "points,", V[hem].min(0).round(3), "to", V[hem].max(0).round(3))

    # his arm belongs to its own bones only, and bends at the middle of its elbow
    mine = np.unique(F[onarm])
    hand = Wt[mine][:, ARM(s)[2:]].copy()
    hand *= np.minimum(1, 1 / np.maximum(hand.sum(1, keepdims=True), 1e-9))
    bend = smooth(-.065, .065, (V[mine] - elbow) @ along)
    Wt[mine] = 0
    Wt[np.ix_(mine, ARM(s)[2:])] = hand
    Wt[mine, ID["arm" + s]] = (1 - hand.sum(1)) * (1 - bend)
    Wt[mine, ID["fore" + s]] = (1 - hand.sum(1)) * bend
    # nothing else follows them, but for the sleeve, which goes a little of the way
    rest = np.setdiff1d(np.arange(len(V)), mine)
    Wt[rest, ID["chest"]] += Wt[np.ix_(rest, ARM(s))].sum(1)
    Wt[np.ix_(rest, ARM(s))] = 0
    vest = np.unique(F[~onarm])
    vest = vest[(V[vest, 0] * side > .1) & (V[vest, 1] > .58) & (V[vest, 1] < .97)]
    gap = cKDTree(V[hem]).query(V[vest])[0]
    share_ = (.1 + .3 * smooth(.72, .88, V[vest, 1])) * (1 - smooth(0, .09, gap)) * smooth(.1, .17, V[vest, 0] * side)
    Wt[vest] *= (1 - share_)[:, None]
    Wt[vest, ID["arm" + s]] += share_

    # the round of his shoulder sits about the joint, so it looks the same whichever way the arm points
    way = shoulder - cut_at; far = np.linalg.norm(way); way /= far
    out = V[root] - cut_at
    out -= (out @ way)[:, None] * way
    wide = np.linalg.norm(out, axis=1, keepdims=True); round_ = out / wide
    rings = []
    for t in np.linspace(.18, 1, 5):
        rings.append(cut_at + way * far * t + round_ * (wide * (1 - smooth(0, 1, np.array(t))) + .081 * smooth(0, 1, np.array(t))))
    for a in np.radians([22, 45, 68]):
        rings.append(shoulder + way * .081 * np.sin(a) + round_ * .081 * np.cos(a))
    held = np.zeros((len(root), len(bones))); held[:, ID["arm" + s]] = 1
    rows(root, rings, held)

    inward = centre - V[hem]
    inward -= (inward @ facing)[:, None] * facing
    toward = inward / np.linalg.norm(inward, axis=1, keepdims=True)
    lining.append(rows(hem, [V[hem] + toward * .005 + facing * .0015, V[hem] + toward * .009 - facing * .006, V[hem] + inward * .16 - facing * .03, V[hem] + inward * .45 - facing * .055], Wt[hem]))
    loops.append(V[hem])

hem = np.minimum(cKDTree(np.vstack(loops)).query(V)[0], .05)
for s in "LR":
    hem[Wt[:, ARM(s)].sum(1) > .5] = .05
hem[np.concatenate(lining)] = 0

# where the vest lies on his chest both share their bones evenly, or the fold between them opens in dark teeth when he leans
lies = np.flatnonzero((Wt[:, ARM("L") + ARM("R")].sum(1) < .5) & (share(FIN) < .05) & (V[:, 1] > .42) & (V[:, 1] < 1.04))
far, near = cKDTree(V[lies]).query(V[lies], k=96, distance_upper_bound=.04)
seen = np.isfinite(far)
even = np.where(seen, np.exp(-np.where(seen, far, 9) ** 2 / (2 * .014 ** 2)), 0)
even = np.einsum("nk,nkb->nb", even / even.sum(1, keepdims=True), Wt[lies][np.where(seen, near, 0)])
much = (smooth(.46, .54, V[lies, 1]) * (1 - smooth(.94, 1.0, V[lies, 1])) * ~near_face[lies])[:, None]
Wt[lies] += much * (even - Wt[lies])
e = np.unique(np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0)
A = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(V),) * 2).tocsr()
A = A + A.T
A = sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
free = smooth(.35, .8, share(LIMB)) * ~near_face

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
np.savez(f"{work}/body.npz", v=V, f=F, uv=UV.reshape(-1, 2), normal=normal, joints=idx.astype("u2"), weights=val.astype("f4"), hem=hem.astype("f4"))
for name, who in (("hands", HAND), ("limbs", LIMB), ("fins", FIN)):
    print(name, (share(who)[F].mean(1) > .5).sum(), "triangles")
print("points", first, "to", len(V), "triangles", len(face["body_f"]), "to", len(F))
