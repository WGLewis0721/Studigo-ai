"""Builds his goggles as a solid object fitted to his own head.

    python scripts/character/goggles.py

The cups rest on the slope above his brows, either side of his crest, on padding cut to his skin. The strap
is laid along his skin: down in front of the big fin, through the gap between two fins, and round the back
into the notch between two plates.
"""
import numpy as np

from fit import Him, Solid, rounded, save, scatter, unit

MAIN, TRIM, LENS, PAD, BRASS, STRAP = range(6)
him, solid = Him(), Solid()

# --- where a cup sits -----------------------------------------------------------
UP, OUT, SPACING, RADIUS = np.radians(54), np.radians(28), 0.121, 0.083
axis = np.array([np.sin(OUT) * np.cos(UP), np.sin(UP), np.cos(OUT) * np.cos(UP)])
side = unit(np.cross([0, 1, 0], axis))
over = np.cross(axis, side)
turn = np.linspace(0, 2 * np.pi, 65)
spokes = np.cos(turn)[:, None] * side + np.sin(turn)[:, None] * over
middle = np.array([SPACING, 1.443, 0.5])


def skin_under(reach, pose="rest"):
    """How high his skin rises under a ring of the cup, measured along its axis."""
    start = middle + spokes[:-1] * reach + axis * 0.3
    far, what = him.cast(start, np.tile(-axis, (64, 1)), pose)
    return 0.3 - far, what


height, what = skin_under(RADIUS)
tight = max(skin_under(r)[0].max() for r in (0.03, 0.055, RADIUS))
middle = middle + axis * (tight + 0.004)
gap = np.r_[height - tight - 0.004, 0]
gap[-1] = gap[0]
print("cup stands", (tight + 0.004).round(4), "over its mark. Padding is", (-gap.max()).round(4), "to", (-gap.min()).round(4), "deep and meets", {int(k): int((what == k).sum()) for k in set(what)}, "(0 skin, 1 fin, 2 crest)")


def lathe(line, part, around=6.0, wobble=None):
    """Spins a line of (distance from the axis, height along it) round the cup."""
    line = np.asarray(line, float)
    r, h = line[:, 0], line[:, 1]
    p = np.stack([middle + spokes * (r[k] + (wobble[:, k][:, None] if wobble is not None else 0)) + axis * h[k] for k in range(len(line))])
    along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    uv = np.stack(np.broadcast_arrays(turn[None] / (2 * np.pi) * around, along[:, None] / 0.05), -1)
    solid.grid(p[:, ::-1], uv[:, ::-1], part)


# padding: a soft roll from the back of the cup down to his skin, sunk a hair into it
steps = np.linspace(0, 1, 12)
deep = np.minimum(gap, -0.004) - 0.004
bulge = 0.007 * np.sin(np.pi * np.clip(steps, 0, 1)) ** 0.7
pad = np.stack([middle + spokes * (RADIUS - 0.005 + bulge[k] + 0.004 * t) + axis * (deep[:, None] * (1 - t) + 0.004 * t) for k, t in enumerate(steps)])
solid.grid(pad[:, ::-1], np.stack(np.broadcast_arrays(turn[None] * 4, steps[:, None]), -1)[:, ::-1], PAD)
# the cup, the ring round the glass, and the glass
lathe(rounded([(RADIUS - 0.012, 0), (RADIUS + 0.002, 0), (RADIUS + 0.004, 0.032), (RADIUS - 0.004, 0.036)], 0.005), MAIN)
lathe(rounded([(RADIUS - 0.006, 0.026), (RADIUS + 0.010, 0.027), (RADIUS + 0.013, 0.040), (RADIUS + 0.004, 0.054), (RADIUS - 0.010, 0.056), (RADIUS - 0.017, 0.045), (RADIUS - 0.018, 0.034)], 0.007, 6), TRIM)
glass = RADIUS - 0.0165
dome = np.linspace(1, 0, 12)
lathe(np.c_[dome * glass, 0.040 + 0.015 * (1 - dome**2)], LENS, 1.0)

# four pins hold the ring
ball_u, ball_v = np.meshgrid(np.linspace(0, 2 * np.pi, 11), np.linspace(0, np.pi / 2, 5))
for a in np.radians([45, 135, 225, 315]):
    out = np.cos(a) * side + np.sin(a) * over
    at = middle + out * (RADIUS - 0.0025) + axis * 0.0552
    across = np.cross(axis, out)
    p = at + 0.0062 * (np.sin(ball_v)[..., None] * (np.cos(ball_u)[..., None] * out + np.sin(ball_u)[..., None] * across)) + 0.0045 * np.cos(ball_v)[..., None] * axis
    solid.grid(p[::-1], np.zeros((*ball_u.shape, 2)), BRASS)


def sweep(path, up, half, thick, part, ridge=0.0, start=0.0):
    """A flat band along a path: `up` points away from him, `half` is half its width."""
    path, up = np.asarray(path, float), unit(np.asarray(up, float))
    ahead = unit(np.gradient(path, axis=0))
    across = unit(np.cross(ahead, up))
    up = np.cross(across, ahead)
    half, thick = np.broadcast_to(half, len(path)), np.broadcast_to(thick, len(path))
    ring = rounded([(0, -1), (1, -1), (1, 1), (0, 1), (-1, 1), (-1, -1), (0, -1)], [0, 0.28, 0.42, 0, 0.42, 0.28, 0], 5)
    x, y = ring[:, 0], ring[:, 1]
    lift = ridge * np.exp(-(((np.abs(x) - 0.82) / 0.1) ** 2)) * (y > 0.5)
    p = path[:, None] + across[:, None] * (x[None, :, None] * half[:, None, None]) + up[:, None] * (((y[None] * 0.5) * thick[:, None] + lift[None])[..., None])
    along = start + np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    uv = np.stack(np.broadcast_arrays(along[:, None] / 0.05, x[None] * 0.5 + 0.5), -1)
    solid.grid(p, uv, part)
    for end, flip in ((0, 1), (-1, -1)):
        q = np.vstack([p[end].mean(0), p[end]])
        i = np.arange(1, len(q) - 1)
        solid.add(q, np.c_[np.zeros(len(i), int), i, i + 1][:, ::flip], np.full((len(q), 2), 0.5), part)


# --- the strap ------------------------------------------------------------------
# (angle round his head from the front, height). It runs down in front of the fin and tucks under it.
MARKS = np.array([[46, 1.415], [50, 1.392], [52.5, 1.366], [55, 1.336], [60, 1.300], [70, 1.268], [83, 1.255], [97, 1.254], [112, 1.257], [132, 1.270], [155, 1.287], [168, 1.291], [180, 1.291]])
WIDE, THICK, CORE = 0.0185, 0.0085, np.array([0, 0, 0.25])


def curve(marks, count):
    """A smooth line through the marks, evenly spaced."""
    from scipy.interpolate import PchipInterpolator
    a, y = PchipInterpolator(np.arange(len(marks)), marks[:, 0]), PchipInterpolator(np.arange(len(marks)), marks[:, 1])
    t = np.linspace(0, len(marks) - 1, 2000)
    k = np.r_[0, np.cumsum(np.hypot(np.diff(np.radians(a(t))) * 0.24, np.diff(y(t))))]
    t = np.interp(np.linspace(0, k[-1], count), k, t)
    return np.radians(a(t)), y(t)


COUNT, LANES = 120, np.linspace(-1, 1, 5)
angle, tall = curve(MARKS, COUNT)
slope = np.gradient(tall) / np.maximum(np.gradient(angle) * 0.24, 1e-6)
lean = np.arctan(slope)
reach = np.zeros((COUNT, 5))
on_fin = np.zeros((COUNT, 5), bool)
for j, lane in enumerate(LANES):
    a, y = angle - np.sin(lean) * lane * WIDE / 0.24, tall + np.cos(lean) * lane * WIDE
    far, what = him.cast(np.c_[np.zeros(COUNT), y, np.full(COUNT, 0.25)], np.c_[np.sin(a), np.zeros(COUNT), np.cos(a)])
    reach[:, j], on_fin[:, j] = far, (what == 1) & (angle > np.radians(66))
print("strap samples that meet a fin:", int(on_fin.sum()), "of", on_fin.size)


def settle(line, hidden):
    """Bridges what a fin hides, then lets the strap pull smooth without ever cutting into him."""
    i = np.arange(len(line))
    near = np.convolve(np.pad(hidden, 2, "edge"), np.ones(5), "valid") > 0
    line = np.where(near, np.interp(i, i[~near], line[~near]), line)
    out = line.copy()
    for _ in range(40):
        soft = np.pad(out, 1, "edge")
        out = np.maximum(0.25 * soft[:-2] + 0.5 * out + 0.25 * soft[2:], line)
    return out


reach = np.stack([settle(reach[:, j], on_fin[:, j]) for j in range(5)], 1)
lanes = np.stack([np.stack([reach[:, j] * np.sin(angle - np.sin(lean) * lane * WIDE / 0.24), tall + np.cos(lean) * lane * WIDE, 0.25 + reach[:, j] * np.cos(angle - np.sin(lean) * lane * WIDE / 0.24)], -1) for j, lane in enumerate(LANES)], 1)
ahead = unit(np.gradient(lanes[:, 2], axis=0))
outward = unit(np.cross(lanes[:, 4] - lanes[:, 0], ahead))
outward *= np.sign((outward * (lanes[:, 2] - [0, 1.3, 0.25])).sum(1))[:, None]
for _ in range(6):
    soft = np.pad(outward, ((1, 1), (0, 0)), "edge")
    outward = unit(soft[:-2] + 2 * outward + soft[2:])
# a flat band has to clear the highest of the skin under its width
clear = ((lanes - lanes[:, 2:3]) * outward[:, None]).sum(-1).max(1)
strap = lanes[:, 2] + outward * (np.maximum(clear, 0) * np.interp(angle, np.radians([130, 160]), [0.7, 1.0]) + THICK / 2 - 0.0012 + 0.003 * np.clip((angle - 2.7) / 0.3, 0, 1))[:, None]

# it starts inside the cup's outer wall
first = int(np.argmax(tall < 1.372))
away = strap[first] - middle
way = unit(away - axis * (away @ axis))
door = middle + way * (RADIUS - 0.004) + axis * 0.015
t = np.linspace(0, 1, 9)[:-1, None]
ahead0 = strap[first + 1] - strap[first]
hand = np.linalg.norm(strap[first] - door)
b1, b2 = door + unit(way - 0.25 * axis) * hand * 0.4, strap[first] - unit(ahead0) * hand * 0.4
lead = (1 - t) ** 3 * door + 3 * (1 - t) ** 2 * t * b1 + 3 * (1 - t) * t**2 * b2 + t**3 * strap[first]
top = unit((1 - t) * axis + t * outward[first])
path, face = np.vstack([lead, strap[first:]]), np.vstack([top, outward[first:]])
path[-1, 0] = 0
sweep(path, face, WIDE, THICK, STRAP, ridge=0.0012)

# a buckle on the piece in front of the fin
at = int(np.abs(tall - 1.334).argmin())
b_ahead, b_up = unit(strap[at + 1] - strap[at - 1]), outward[at]
b_side = np.cross(b_up, b_ahead)
frame = rounded([(0, -1), (1, -1), (1, 1), (-1, 1), (-1, -1), (0, -1)], [0, 0.35, 0.35, 0.35, 0.35, 0], 5)
line = strap[at] + b_side * frame[:, :1] * (WIDE + 0.0065) + b_ahead * frame[:, 1:] * 0.0165 + b_up * 0.004


def tube(line, up, wide, tall_, part):
    """A closed loop of bar, a little flattened."""
    ahead = unit(np.roll(line[:-1], -1, 0) - np.roll(line[:-1], 1, 0))
    ahead = np.vstack([ahead, ahead[:1]])
    out = unit(np.cross(ahead, up))
    a = np.linspace(0, 2 * np.pi, 13)
    p = line[:, None] + out[:, None] * (np.cos(a) * wide)[None, :, None] + up * (np.sin(a) * tall_)[None, :, None]
    solid.grid(p, np.zeros((*p.shape[:2], 2)), part)


tube(line, b_up, 0.0052, 0.0058, TRIM)
bar = np.linspace(-1, 1, 7)[:, None]
sweep(strap[at] + b_side * bar * (WIDE + 0.004) + b_up * (0.0062 + 0.001 * (1 - bar**2)), np.tile(b_up, (7, 1)), 0.004, 0.005, BRASS)

solid.mirrored()

# --- the bridge, over his brow and in front of his crest -------------------------
inner = middle + unit(np.array([-1.0, -0.45, 0.25]) - axis * (np.array([-1.0, -0.45, 0.25]) @ axis)) * (RADIUS - 0.002) + axis * 0.017
far, _ = him.cast(np.array([[0, 1.445, 1.2]]), np.array([[0, -0.0, -1.0]]))
crown = np.array([0, 1.445, 1.2 - far[0]]) + unit(np.array([0, 0.8, 0.6])) * 0.012
t = np.linspace(-1, 1, 25)[:, None]
mirror = np.array([-1, 1, 1])
line = np.where(t > 0, inner, inner * mirror) * np.abs(t) ** 1.6 + crown * (1 - np.abs(t) ** 1.6)
line[:, 0] = (t * inner[0])[:, 0]
sweep(line, np.tile(unit(np.array([0, 0.75, 0.66])), (25, 1)), 0.0125 + 0.004 * np.abs(t[:, 0]), 0.012, TRIM)

# a keeper at the back, where the two ends of the strap meet
back = strap[-1] * [0, 1, 1]
bar = np.linspace(-1, 1, 9)[:, None]
sweep(back + np.array([1, 0, 0]) * bar * 0.017 + np.array([0, 0, -1]) * (0.0065 - 0.0015 * bar**2), np.tile([0, 0, -1.0], (9, 1)), WIDE + 0.002, 0.009, TRIM)
for x in (-0.0095, 0.0095):
    p = back + np.array([x, 0, -0.0108]) + 0.0045 * np.stack([np.sin(ball_v) * np.cos(ball_u), np.sin(ball_v) * np.sin(ball_u), -0.7 * np.cos(ball_v)], -1)
    solid.grid(p, np.zeros((*ball_u.shape, 2)), BRASS)

# when his brows go up they push the cups up his forehead, and the strap gives from the fin forward
save("goggles", "head", solid, him, rides={"pivot": [1.26, 0.27], "from": 0.3, "to": 0.43, "turn": 0.105})
p, _, _, part, tri = solid.arrays()
# how deep any of it sits inside him: only the padding and the underside of the strap may touch
probe = scatter(p, tri[np.isin(part[tri[:, 0]], [MAIN, TRIM, LENS, BRASS, STRAP])], 4000)
way = unit(probe - np.array([0, 1.28, 0.27]))
for pose in him.poses:
    far, what = him.cast(np.tile([0, 1.28, 0.27], (len(probe), 1)), way, pose)
    deep = far - np.linalg.norm(probe - [0, 1.28, 0.27], axis=1)
    print(pose, "under his skin by more than 3 mm of 1.7 m:", f"{((deep > 0.003) & (what == 0)).mean():.1%}", "deepest", deep[what == 0].max().round(4), "| under a fin or crest:", f"{((deep > 0.003) & (what > 0)).mean():.1%}")
