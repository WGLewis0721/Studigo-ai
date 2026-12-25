"""Shared helpers for the character build: glTF in and out, and the face map."""
import json
import struct

import numpy as np

# The face is star-shaped around this point, so azimuth and elevation from it
# give every point of the front of the head one address.
HEAD = np.array([0.0, 1.17, 0.25])

CT = {5126: "f4", 5123: "u2", 5125: "u4", 5121: "u1"}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read_glb(path):
    raw = open(path, "rb").read()
    n = struct.unpack("<I", raw[12:16])[0]
    doc = json.loads(raw[20 : 20 + n])
    return doc, raw[28 + n :]


def accessor(doc, blob, i):
    a = doc["accessors"][i]
    v = doc["bufferViews"][a["bufferView"]]
    c = NC[a["type"]]
    off = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    return np.frombuffer(blob, CT[a["componentType"]], a["count"] * c, off).reshape(a["count"], c).copy()


def to_map(p):
    d = p - HEAD
    r = np.linalg.norm(d, axis=-1)
    return np.stack([np.arctan2(d[..., 0], d[..., 2]), np.arcsin(np.clip(d[..., 1] / np.maximum(r, 1e-9), -1, 1)), r], -1)


def from_map(a, e, r):
    return np.stack([r * np.sin(a) * np.cos(e), r * np.sin(e), r * np.cos(a) * np.cos(e)], -1) + HEAD


def vertex_normals(p, f):
    n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    out = np.zeros_like(p)
    for i in range(3):
        np.add.at(out, f[:, i], n)
    return out / (np.linalg.norm(out, axis=1, keepdims=True) + 1e-12)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# The base model's eyes are a quarter of the height of his head. In the approved film they are a third.
EYE_AT, EYE_HALF, EYE_GROWS = (.515, .205), (.221, .173), (.15, .27)


def widen(p):
    """Face map points once his eyes are opened up to the size they have in the film.

    The skin round them gives way evenly and his mouth stays where it was. No point is added, so
    whatever is fitted to his face still fits.
    """
    a, e = np.abs(p[..., 0]) - EYE_AT[0], p[..., 1] - EYE_AT[1]
    near = 1 - smooth(1.08, 2.5, np.hypot(a / EYE_HALF[0], e / EYE_HALF[1]))
    near = near * smooth(-.13, -.01, p[..., 1])
    return np.stack([np.where(p[..., 0] < 0, -1, 1) * (EYE_AT[0] + a * (1 + EYE_GROWS[0] * near)), EYE_AT[1] + e * (1 + EYE_GROWS[1] * near)], -1)
