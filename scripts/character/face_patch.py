"""Rebuilds the front of the head as a clean mesh with a mouth slit and eye openings.

Reads the sampled face map (radius and colour by azimuth and elevation) and the
welded base mesh. Writes face.npz: the patch, the trimmed body and the curves the
runtime uses to build lids, lips, teeth and brows.
"""
import sys

import cv2
import numpy as np
from scipy.interpolate import PchipInterpolator, splev, splprep
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import Delaunay, cKDTree

from common import from_map, smooth, to_map, widen

work = sys.argv[1]
W, H, PX, A0, E1 = 1600, 1050, 0.002, -1.6, 1.0
R = np.fromfile(f"{work}/mapR.f32", "f4").reshape(H, W).astype(float)
C = np.fromfile(f"{work}/mapC.f32", "f4").reshape(H, W, 3).astype(float)
yy, xx = np.mgrid[0:H, 0:W]
AZ, EL = A0 + (xx + 0.5) * PX, E1 - (yy + 0.5) * PX


def sample(img, a, e, order=1):
    c = [(E1 - np.asarray(e)) / PX - 0.5, (np.asarray(a) - A0) / PX - 0.5]
    if img.ndim == 2:
        return map_coordinates(img, c, order=order, mode="nearest")
    return np.stack([map_coordinates(img[..., k], c, order=order, mode="nearest") for k in range(3)], -1)


def closed(points, n):
    p = np.asarray(points, float)
    p = np.vstack([p, p[:1]])
    tck, _ = splprep(p.T, s=0.0006, per=True)
    q = np.array(splev(np.linspace(0, 1, 2000), tck)).T
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    t = np.linspace(0, d[-1], n, endpoint=False)
    return np.c_[np.interp(t, d, q[:, 0]), np.interp(t, d, q[:, 1])]


# --- curves, for the +x side; the other side is the mirror image -------------
BORDER = [(0, .70), (.28, .765), (.52, .765), (.72, .68), (.83, .55), (.92, .43), (1.08, .345), (1.24, .24), (1.29, .08), (1.21, -.07), (1.12, -.2), (1.08, -.36), (.98, -.5), (.74, -.555), (.42, -.56), (.16, -.535), (0, -.525)]
OPENING = [(.293, .10), (.292, .15), (.299, .194), (.318, .238), (.344, .282), (.382, .324), (.424, .352), (.464, .369), (.508, .377), (.558, .376), (.606, .368), (.652, .354), (.69, .33), (.716, .294), (.73, .25), (.734, .206), (.728, .162), (.708, .12), (.67, .084), (.626, .061), (.582, .046), (.538, .037), (.492, .031), (.446, .031), (.40, .038), (.355, .049), (.318, .064)]
border = closed(BORDER + [(-a, e) for a, e in BORDER[-2:0:-1]], 1200)
opening = closed(OPENING, 64)
if cv2.contourArea(opening.astype(np.float32), True) < 0:
    opening = opening[::-1]

# mouth line: the steepest inward step in radius
Rs = 0.5 * (R + R[:, ::-1])
Cs = 0.5 * (C + C[:, ::-1])
col = np.arange(0, 0.531, 0.01)
line = []
for a in col:
    guess = np.interp(a, [0, .1, .2, .3, .4, .5, .53], [-.234, -.23, -.242, -.24, -.207, -.152, -.142])
    e = np.arange(guess + .02, guess - .02, -.001)
    r = sample(Rs, np.full_like(e, a), e)
    line.append(e[np.argmin(np.gradient(gaussian_filter(r, 1.5)))])
line = gaussian_filter(np.r_[line[:0:-1], line], 2.0)
mouth = PchipInterpolator(np.r_[-col[:0:-1], col], line)
CORNER = 0.47


def mouth_el(a):
    return mouth(np.clip(a, -.53, .53))


# --- cut the base mesh along the border --------------------------------------
d = np.load(f"{work}/weld.npz")
V, F, UV = d["W"], d["f"], d["uv"]
m = to_map(V)
poly = border.astype(np.float32).reshape(-1, 1, 2)
sd = np.array([cv2.pointPolygonTest(poly, (float(a), float(e)), True) if z > -.1 else -9 for a, e, z in zip(m[:, 0], m[:, 1], V[:, 2] - .25)])
surf = sample(R, m[:, 0], m[:, 1])
sd[(m[:, 2] > surf + .03)] = -9
sd[np.abs(sd) < 1e-5] = 1e-5
new_v, new_m, cut, keep_f, keep_uv = list(V), [], {}, [], []


def edge(i, j, ui, uj):
    k = (min(i, j), max(i, j))
    t = sd[i] / (sd[i] - sd[j])
    if k not in cut:
        cut[k] = len(new_v)
        new_v.append(V[i] + (V[j] - V[i]) * t)
    return cut[k], ui + (uj - ui) * t


for t in range(len(F)):
    s = sd[F[t]] > 0
    if s.sum() == 0:
        keep_f.append(F[t]); keep_uv.append(UV[t]); continue
    if s.sum() == 3:
        continue
    poly_v, poly_uv = [], []
    for k in range(3):
        i, j = F[t][k], F[t][(k + 1) % 3]
        if sd[i] < 0:
            poly_v.append(i); poly_uv.append(UV[t][k])
        if (sd[i] > 0) != (sd[j] > 0):
            c, u = edge(i, j, UV[t][k], UV[t][(k + 1) % 3])
            poly_v.append(c); poly_uv.append(u)
    for k in range(1, len(poly_v) - 1):
        keep_f.append([poly_v[0], poly_v[k], poly_v[k + 1]]); keep_uv.append([poly_uv[0], poly_uv[k], poly_uv[k + 1]])
new_v = np.array(new_v); keep_f = np.array(keep_f); keep_uv = np.array(keep_uv)
# drop scraps that lost their surroundings (inside of sockets, lips)
import scipy.sparse as sp
import scipy.sparse.csgraph as cg

e = np.concatenate([keep_f[:, [0, 1]], keep_f[:, [1, 2]]])
_, lab = cg.connected_components(sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(new_v),) * 2), directed=False)
main = np.bincount(lab[keep_f[:, 0]]).argmax()
ok = lab[keep_f[:, 0]] == main
keep_f, keep_uv = keep_f[ok], keep_uv[ok]
rim_ids = np.array([c for c in cut.values() if lab[c] == main])
bm = to_map(new_v[rim_ids])
good = np.abs(bm[:, 2] - sample(R, bm[:, 0], bm[:, 1])) < .02
print("cut vertices", len(rim_ids), "on surface", good.sum())
rim_ids, bm = rim_ids[good], bm[good]
ang = np.array([np.argmin(np.hypot(*(border - q[:2]).T)) for q in bm])
o = np.argsort(ang); rim_ids, bm = rim_ids[o], bm[o]

# --- patch points -------------------------------------------------------------
pts, tag = [], []


def add(p, name, gap):
    p = np.atleast_2d(p)
    for q in p:
        if pts and gap and np.min(np.hypot(*(np.array(pts) - q).T)) < gap:
            continue
        pts.append(np.array(q, float)); tag.append(name)


for q in bm:
    pts.append(q[:2].copy()); tag.append("border")


def offset(loop, dist):
    t = np.roll(loop, -1, 0) - np.roll(loop, 1, 0)
    n = np.c_[-t[:, 1], t[:, 0]]
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    q = loop + n * np.reshape(dist, (-1, 1))
    return q


def grow(dist):
    q = offset(opening, np.full(len(opening), dist))
    if cv2.contourArea(q.astype(np.float32)) < cv2.contourArea(opening.astype(np.float32)):
        q = offset(opening, np.full(len(opening), -dist))
    for _ in range(int(dist / .004)):
        q = .5 * q + .25 * (np.roll(q, 1, 0) + np.roll(q, -1, 0))
    return q


rings = [grow(x) for x in (.014, .026, .042, .063, .09)]
for s in (1, -1):
    for k, ring in enumerate(rings):
        add(ring * [s, 1], f"eye{s}" if k == 0 else "f", 0 if k == 0 else .008 + .003 * k)
NM = 61
u = np.linspace(-1, 1, NM)
ma = CORNER * np.sin(u * np.pi / 2 * .96) / np.sin(np.pi / 2 * .96)
mc = np.c_[ma, mouth_el(ma)]
for q in mc:
    pts.append(q.copy()); tag.append("mouth")
for a in (.49, .51, .53):
    for s in (1, -1):
        add([a * s, float(mouth_el(a))], "f", 0)
tn = np.gradient(mc, axis=0); nn = np.c_[-tn[:, 1], tn[:, 0]]; nn /= np.linalg.norm(nn, axis=1, keepdims=True)
for off in (.009, .02, .034, .052, .075):
    for s in (1, -1):
        add(mc + nn * off * s, "f", .0075 + off * .22)
for k in range(1, 9):  # fan around each corner
    for rad in (.012, .026, .042):
        for s in (1, -1):
            th = -np.pi / 2 + np.pi * k / 9
            add([s * (CORNER + rad * np.cos(th)), mc[-1, 1] + rad * np.sin(th)], "f", .009)
step = .03
for j in range(-22, 32):
    for i in range(-46, 47):
        q = ((i + .5 * (j % 2)) * step, j * step * .866)
        if cv2.pointPolygonTest(poly, q, True) < .012:
            continue
        if any(cv2.pointPolygonTest((rings[0] * [s, 1]).astype(np.float32).reshape(-1, 1, 2), q, True) > -.006 for s in (1, -1)):
            continue
        add(q, "f", .021)
# extra detail at the nostrils
for s in (1, -1):
    for i in range(-5, 6):
        for j in range(-4, 5):
            add([s * (.095 + i * .009), -.085 + j * .009], "f", .0078)
P2 = np.array(pts); tag = np.array(tag)
tri = Delaunay(P2 + np.random.default_rng(1).normal(0, 1e-7, P2.shape)).simplices
c2 = P2[tri].mean(1)
loop = bm[:, :2].astype(np.float32).reshape(-1, 1, 2)
eyes = [(rings[0] * [s, 1]).astype(np.float32).reshape(-1, 1, 2) for s in (1, -1)]
inside = np.array([cv2.pointPolygonTest(loop, (float(a), float(e)), False) > 0 and all(cv2.pointPolygonTest(q, (float(a), float(e)), False) < 0 for q in eyes) for a, e in c2])
tri = tri[inside]
a, b, c = P2[tri[:, 0]], P2[tri[:, 1]], P2[tri[:, 2]]
area = (b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]
tri[area < 0] = tri[area < 0][:, [0, 2, 1]]
# split along the mouth, leaving the corners joined
mid = np.where(tag == "mouth")[0]
edges = {tuple(sorted(x)) for t in tri for x in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))}
miss = [i for i in range(len(mid) - 1) if tuple(sorted((mid[i], mid[i + 1]))) not in edges]
print("mouth edges missing", miss)
low = {int(i): len(P2) + k for k, i in enumerate(mid[1:-1])}
c2 = P2[tri].mean(1)
below = c2[:, 1] < mouth_el(c2[:, 0])
for t in np.where(below)[0]:
    tri[t] = [low.get(int(i), int(i)) for i in tri[t]]
P2 = np.vstack([P2, P2[mid[1:-1]]])
side = np.zeros(len(P2)); side[mid] = 1; side[list(low.values())] = -1
lowtag = np.r_[tag, np.full(len(low), "mouthlow")]
used = np.zeros(len(P2), bool); used[tri] = True
print("points", len(P2), "unused", (~used).sum(), "tris", len(tri))

def turned(p):
    a, b, c = p[tri[:, 0]], p[tri[:, 1]], p[tri[:, 2]]
    return (b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]


wide = widen(P2)
wide[: len(bm)] = P2[: len(bm)]
assert (turned(wide) > 0).all(), "opening his eyes folds the skin"
P2 = wide

# --- radius and colour --------------------------------------------------------
line_e = mouth_el(AZ)
open_mask = np.zeros((H, W), np.uint8)
for s in (1, -1):
    q = opening * [s, 1]
    cv2.fillPoly(open_mask, [np.c_[(q[:, 0] - A0) / PX - .5, (E1 - q[:, 1]) / PX - .5].round().astype(np.int32)], 1)
hole = cv2.dilate(open_mask, np.ones((5, 5), np.uint8)) > 0


def blur(img, w, s):
    n = gaussian_filter(w, s)
    if img.ndim == 2:
        return gaussian_filter(img * w, s) / np.maximum(n, 1e-6)
    return np.stack([gaussian_filter(img[..., k] * w, s) / np.maximum(n, 1e-6) for k in range(3)], -1)


past = smooth(.46, .53, np.abs(AZ))
up_w = np.where(EL > line_e + .002, 1.0, past * .8) * ~hole
lo_w = np.where(EL < line_e - .004, 1.0, past * .8) * ~hole
nostril = np.exp(-(((np.abs(AZ) - .095) / .045) ** 2 + ((EL + .087) / .035) ** 2) ** 2)


def finish(w):
    base = blur(Rs, w, 14)
    fine = blur(Rs, w, 5)
    lip = np.exp(-((EL - line_e) / .03) ** 2) * (np.abs(AZ) < .56)
    k = np.clip(lip + nostril, 0, 1)
    return base * (1 - k) + np.where(nostril > .3, blur(Rs, w, 1.2), fine) * k


Rup, Rlo = finish(up_w), finish(lo_w)
upper = (P2[:, 1] > mouth_el(P2[:, 0])) | (side > 0)
upper &= side >= 0
far = smooth(.44, .53, np.abs(P2[:, 0]))
ru, rl = sample(Rup, *P2.T), sample(Rlo, *P2.T)
r = np.where(upper, ru, rl)
# corners join both lips
for i in (mid[0], mid[-1]):
    r[i] = .5 * (ru[i] + rl[i])
edge_d = np.array([cv2.pointPolygonTest(poly, (float(a), float(e)), True) for a, e in P2])
raw = sample(R, *P2.T)
k = smooth(.0, .09, edge_d)
r = raw * (1 - k) + r * k
pos = from_map(P2[:, 0], P2[:, 1], r)
nb = len(bm)
pos[:nb] = new_v[rim_ids]
P2[:nb], r[:nb] = bm[:, :2], bm[:, 2]

ink = hole | (cv2.dilate(open_mask, np.ones((23, 23), np.uint8)) > 0) | ((np.abs(EL - line_e) < .02) & (np.abs(AZ) < .57))
cb = blur(Cs, (~ink).astype(float), 7)
cn = blur(Cs, (~hole).astype(float), 1.0)
colour = cb * (1 - nostril[..., None]) + cn * nostril[..., None]
vc = sample(colour, *P2.T)
vc = sample(C, *P2.T) * (1 - k[:, None]) + vc * k[:, None]

np.savez(f"{work}/face.npz", pos=pos, tri=tri, map=np.c_[P2, r], side=side, colour=vc, tag=lowtag, border_body=rim_ids, body_v=new_v, body_f=keep_f, body_uv=keep_uv,
         rim_l=np.where(tag == "eye1")[0], rim_r=np.where(tag == "eye-1")[0], opening=widen(opening), mid=mid, midlow=np.array([low.get(int(i), int(i)) for i in mid]), mouth_a=col, mouth_e=mouth_el(col))
