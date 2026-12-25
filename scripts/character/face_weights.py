"""Smooth influence of every facial handle on the face patch.

Each handle gets a biharmonic weight field: 1 at the handle, 0 at every other
handle and along the border, and as smooth as possible in between. Regions can
then move on their own without creasing the skin between them.
"""
import sys

import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as spl
from scipy.interpolate import CubicSpline

from common import vertex_normals, widen

work = sys.argv[1]
d = np.load(f"{work}/face.npz", allow_pickle=True)
P, T, M = d["pos"], d["tri"], d["map"]
n = len(P)
mid, midlow = d["mid"], d["midlow"]


def cotan(P, T):
    I, J, V = [], [], []
    for k in range(3):
        i, j, o = T[:, k], T[:, (k + 1) % 3], T[:, (k + 2) % 3]
        a, b = P[i] - P[o], P[j] - P[o]
        c = (a * b).sum(1) / (np.linalg.norm(np.cross(a, b), axis=1) + 1e-9)
        c = np.clip(c, 0.05, 8)
        I += [i, j]; J += [j, i]; V += [c / 2, c / 2]
    A = sp.coo_matrix((np.concatenate(V), (np.concatenate(I), np.concatenate(J))), shape=(n, n)).tocsr()
    return A - sp.diags(np.asarray(A.sum(1)).ravel())


L = cotan(P, T)
area = np.zeros(n)
ta = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1) / 6
for k in range(3):
    np.add.at(area, T[:, k], ta)
Q = L.T @ sp.diags(1 / area) @ L

names, cons = [], {}


def pin(verts, values):
    for v, x in zip(np.atleast_1d(verts), np.atleast_2d(values)):
        cons[int(v)] = x


def near(a, e, k=3):
    return np.argsort(np.hypot(M[:, 0] - a, M[:, 1] - e))[:k]


LIPS = ["cornerR", "R3", "R2", "R1", "C", "L1", "L2", "L3", "cornerL"]
names = [f"up{x}" if "corner" not in x else x for x in LIPS] + [f"lo{x}" for x in LIPS[1:-1]]
extra = [("chin", 0, -.40), ("jawL", .42, -.40), ("jawR", -.42, -.40), ("cheekL", .64, -.07), ("cheekR", -.64, -.07), ("underL", .52, -.015), ("underR", -.52, -.015), ("nose", 0, -.05), ("noseL", .19, -.10), ("noseR", -.19, -.10),
         ("browInL", .24, .43), ("browInR", -.24, .43), ("browMidL", .47, .50), ("browMidR", -.47, .50), ("browOutL", .76, .42), ("browOutR", -.76, .42), ("bridge", 0, .30)]
names += [x[0] for x in extra]
K = len(names)
# each lip handle leads its own stretch of the lip
s = np.linspace(-1, 1, len(mid))
knots = np.array([-1, -.86, -.6, -.3, 0, .3, .6, .86, 1])
NL = len(knots)
B = np.zeros((len(s), NL))
for h in range(NL):
    B[:, h] = CubicSpline(knots, np.eye(NL)[h], bc_type="natural")(s)
for i, v in enumerate(mid):
    x = np.zeros(K); x[:NL] = B[i]; pin(v, x)
for i, v in enumerate(midlow):
    if v == mid[i]:
        continue
    x = np.zeros(K); x[0], x[NL - 1] = B[i, 0], B[i, -1]; x[NL : 2 * NL - 2] = B[i, 1:-1]; pin(v, x)
for k, (nm, a, e) in enumerate(extra):
    pin(near(*widen(np.array([a, e])), 4), np.tile(np.eye(K)[2 * NL - 2 + k], (4, 1)))
for v in np.where(d["tag"] == "border")[0]:
    pin(v, np.zeros(K))
fixed = np.array(sorted(cons)); val = np.array([cons[i] for i in fixed])
free = np.setdiff1d(np.arange(n), fixed)
lu = spl.splu((Q[free][:, free] + 1e-9 * sp.eye(len(free))).tocsc())
X = np.zeros((n, K)); X[fixed] = val
rhs = -(Q[free][:, fixed] @ val)
X[free] = lu.solve(np.asarray(rhs))
print("weights range", X.min().round(3), X.max().round(3), "nonzero share", (np.abs(X) > .004).mean().round(3))
np.savez(f"{work}/weights.npz", X=X, names=np.array(names))

# shading normals that match the body along the border
bv, bf = d["body_v"], d["body_f"]
rim = d["border_body"]
nb = len(rim)
remap = np.r_[rim, np.arange(n - nb) + len(bv)]
allv = np.vstack([bv, P[nb:]])
N = vertex_normals(allv, np.vstack([bf, remap[T]]))
fn = N[remap]
np.savez(f"{work}/normals.npz", body=N[: len(bv)], face=fn)
