"""Draws the gold embroidery on his vest.

The vest is unrolled round his body: angle across, height up. The pattern is then
fitted to its real outline: a double line follows every edge, a vine climbs each
front panel, and a flame sits in the middle of his back. What is saved is not a
picture but the distance to the nearest edge of thread, so a renderer can draw it
sharp at any size.
"""
import sys

import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import binary_closing, binary_opening, distance_transform_edt, gaussian_filter, gaussian_filter1d

work = sys.argv[1]
cloth = np.load(f"{work}/cloth.npz")
# metres on the vest, unrolled at the radius of his chest
ROUND, LOW, HIGH, FINE = 0.245, 0.40, 1.10, 0.0011
WIDE, TALL = int(2 * np.pi * ROUND / FINE), int((HIGH - LOW) / FINE)
AXIS = 0.33
REACH = 0.012

p, n = cloth["place"], cloth["turn"]
out = (n[:, 0] * p[:, 0] + n[:, 2] * (p[:, 2] - AXIS)) / np.maximum(np.hypot(p[:, 0], p[:, 2] - AXIS), 1e-6)
p = p[out > 0.35]
a = np.arctan2(p[:, 0], p[:, 2] - AXIS)
column, row = ((a / np.pi + 1) / 2 * WIDE).astype(int).clip(0, WIDE - 1), ((HIGH - p[:, 1]) / FINE).astype(int).clip(0, TALL - 1)
shape = np.zeros((TALL, WIDE), bool)
shape[row, column] = True
# join it up across the seam at his back before working out its edges
ring = np.hstack([shape, shape, shape])
ring = binary_opening(binary_closing(ring, np.ones((15, 15))), np.ones((15, 15)))
# a tailor cuts a smooth line, whatever the mesh does
ring = gaussian_filter(ring.astype("f4"), 13) > 0.5
inside = gaussian_filter(distance_transform_edt(ring), 5)[:, WIDE : 2 * WIDE] * FINE
panel = ring[:, WIDE : 2 * WIDE]

ink = np.zeros((TALL, WIDE), "u1")
ink[(np.abs(inside - 0.021) < 0.0036) | (np.abs(inside - 0.0315) < 0.0014)] = 255
room = inside - 0.040


def draw(points, width):
    """A line that thins towards its end, in thread."""
    points = np.asarray(points)
    for i in range(len(points) - 1):
        w = width * (1 - 0.62 * i / max(1, len(points) - 2))
        cv2.line(ink, tuple(int(v) for v in points[i]), tuple(int(v) for v in points[i + 1]), 255, max(1, int(round(w / FINE))), cv2.LINE_AA)


def leaf(at, way, size, plump=0.34):
    t = np.linspace(0, 1, 14)
    way = np.asarray(way) / np.linalg.norm(way)
    side, bulge = np.array([-way[1], way[0]]), plump * np.sin(np.pi * t**0.72)
    line = np.asarray(at) + (t * size / FINE)[:, None] * way
    edge = np.r_[line + (bulge * size / FINE)[:, None] * side, (line - (bulge * size / FINE)[:, None] * side)[::-1]]
    cv2.fillPoly(ink, [edge.round().astype("i4")], 255, cv2.LINE_AA)


def curl(at, way, size, turn):
    """A tendril that leaves the stem and winds up into itself, with a berry in the middle."""
    way, at = np.asarray(way) / np.linalg.norm(way), np.asarray(at, float)
    line, heading, step = [at], np.arctan2(way[1], way[0]), size / FINE / 9
    for i in range(34):
        heading += turn * (0.07 + 0.019 * i)
        line.append(line[-1] + step * (1 - i / 48) * np.array([np.cos(heading), np.sin(heading)]))
    draw(line, 0.0052)
    cv2.circle(ink, tuple(line[-1].round().astype(int)), int(0.0042 / FINE), 255, -1, cv2.LINE_AA)


def clear(at, size):
    x, y = int(at[0]), int(at[1])
    return 0 <= x < WIDE and 0 <= y < TALL and room[y, x] > size


for s in (-1, 1):
    middle, stem = WIDE / 2, []
    for y in range(TALL):
        xs = np.arange(int(0.18 * ROUND / FINE), int(1.25 * ROUND / FINE))
        free = room[y, (middle + s * xs).astype(int)]
        if free.max() > 0.006:
            stem.append((y, middle + s * xs[free > 0.6 * free.max()].mean()))
    stem = np.array(stem)[::-1]
    y, x = stem[:, 0], gaussian_filter1d(stem[:, 1], 26, mode="nearest")
    x = x + s * np.sin((y[0] - y) * FINE / 0.075 * np.pi) * 0.011 / FINE
    line = np.c_[x, y][8:-10]
    draw(line[::4], 0.0062)
    gap = int(0.078 / FINE)
    for k, i in enumerate(range(int(0.018 / FINE), len(line) - gap // 2, gap)):
        here, up = line[i], line[min(i + 12, len(line) - 1)] - line[max(i - 12, 0)]
        up = up / np.linalg.norm(up)
        for hand in (1, -1):
            away = np.array([-up[1], up[0]]) * hand
            start = line[min(i + (gap // 2 if hand < 0 else 0), len(line) - 1)]
            left = max(0.0, min(room[int(np.clip((start + away * d / FINE)[1], 0, TALL - 1)), int((start + away * d / FINE)[0]) % WIDE] for d in (0.01, 0.03)))
            size = float(np.clip(left + 0.022, 0.0, 0.072))
            if size > 0.026 and clear(start, 0.0):
                curl(start, up * 0.9 + away * 0.8, size, hand)
            leaf(start, up * 0.35 + away, 0.027)
            leaf(start + up * 0.017 / FINE, up + away * 0.8, 0.02)
    leaf(line[-1], line[-1] - line[-9], 0.032)

# the flame on his back, drawn the way the one on his tail is
ys, xs = np.nonzero(np.roll(panel, WIDE // 2, 1)[:, WIDE // 2 - 60 : WIDE // 2 + 60])
centre, tall = np.array([WIDE / 2, (ys.min() + ys.max()) / 2]), 0.23
gx, gy = np.meshgrid(np.arange(WIDE), np.arange(TALL))
x, y = (gx - centre[0]) * FINE / tall, 0.5 - (gy - centre[1]) * FINE / tall


def tongue(x, y, lean, tall, wide):
    y = y / tall
    up = y.clip(0, 1)
    return wide * np.sqrt((y * 3.2 + 0.12).clip(0, 1)) * (1 - up) ** 0.9 * (1 + 0.5 * up) - np.abs(x - lean * np.sin(up * 2.6) * up) - (-y).clip(0, None) * 2 - (y - 0.9).clip(0, None) * 2


fire = np.maximum.reduce([tongue(x, y, 0.1, 1.0, 0.31), tongue(x + 0.13, y, -0.34, 0.6, 0.19), tongue(x - 0.13, y, 0.36, 0.7, 0.18)])
back = (((fire > 0) & (fire < 0.05)) | (fire > 0.115)).astype("u1") * 255
ink = np.maximum(ink, np.roll(back, WIDE // 2, 1))

sewn = (ink > 127) & panel
ring = np.hstack([sewn, sewn, sewn])
far = (distance_transform_edt(ring) - distance_transform_edt(~ring))[:, WIDE : 2 * WIDE] * FINE
picture = (np.clip(far / REACH, -1, 1) * 0.5 + 0.5) * 255
small = cv2.resize(picture.astype("f4"), (1024, 512), interpolation=cv2.INTER_AREA)
Image.fromarray(small.round().astype("u1")).save(f"{work}/thread.png")
Image.fromarray((sewn * 200 + panel * 55).astype("u1")).save(f"{work}/thread-look.png")
print("vest", panel.mean().round(3), "sewn", (sewn.sum() / max(1, panel.sum())).round(3), "picture", small.shape)
