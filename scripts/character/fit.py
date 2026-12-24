"""What every piece of gear needs: his real skin to be fitted to, solid shapes, and the file a renderer loads.

Gear is built around the shipped character, so run it again whenever studigo.glb or studigo-face.bin is rebuilt.
"""
import json
import pathlib
import struct
import subprocess
import tempfile

import numpy as np

root = pathlib.Path(__file__).resolve().parents[2]
shipped = root / "apps/web/public/mascot/character"
TYPES = {5120: "i1", 5121: "u1", 5123: "u2", 5125: "u4", 5126: "f4"}
SIZES = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


class Him:
    """His body and face at rest, as triangles. `kind` says what a triangle is: 0 skin, 1 an ear fin, 2 his crest."""

    def __init__(self):
        raw = open(shipped / "studigo.glb", "rb").read()
        n = struct.unpack("<I", raw[12:16])[0]
        doc, blob = json.loads(raw[20 : 20 + n]), raw[28 + n :]

        def read(i):
            a = doc["accessors"][i]
            v, t, c = doc["bufferViews"][a["bufferView"]], np.dtype(TYPES[a["componentType"]]), SIZES[a["type"]]
            wide = v.get("byteStride", c * t.itemsize)
            rows = np.frombuffer(blob, "u1", a["count"] * wide, v.get("byteOffset", 0)).reshape(-1, wide)[:, : c * t.itemsize]
            return np.frombuffer(rows.tobytes(), t).reshape(-1, c)

        mesh, skin = doc["meshes"][0]["primitives"][0], doc["skins"][0]
        at = mesh["attributes"]
        names = [doc["nodes"][j]["name"] for j in skin["joints"]]
        bind = read(skin["inverseBindMatrices"])[0].reshape(4, 4).T
        self.body = read(at["POSITION"]) / 65535 * bind[0, 0] + bind[:3, 3] + np.array(doc["nodes"][skin["joints"][0]]["translation"])
        self.body_normal = unit(read(at["NORMAL"])[:, :3] / 127)
        tri, joints, weights = read(mesh["indices"]).reshape(-1, 3), read(at["JOINTS_0"]), read(at["WEIGHTS_0"]) / 255
        share = lambda start: (weights * np.array([x.startswith(start) for x in names])[joints]).sum(1)
        kind = np.where(share("crest") > 0.3, 2, np.where(share("fin") > 0.3, 1, 0))
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run(["node", "--experimental-strip-types", "--no-warnings", str(root / "scripts/character/head.mts"), f"{temp}/head.json"], check=True)
            face = json.load(open(f"{temp}/head.json"))
        self.skin = face["skin"]
        self.poses = {k: np.array(face[k]).reshape(-1, 3) for k in ("rest", "up", "down", "wide")}
        head = tri[(self.body[tri][:, :, 1] > 1.0).all(1)]
        self.tri = np.vstack([head, np.array(face["index"]).reshape(-1, 3) + len(self.body)])
        self.kind = np.r_[kind[head].max(1), np.zeros(len(self.tri) - len(head), int)]

    def points(self, pose="rest"):
        return np.vstack([self.body, self.poses[pose]])

    def cast(self, start, way, pose="rest"):
        """How far each ray goes before it meets him, and what it meets there."""
        v = self.points(pose)
        a = v[self.tri[:, 0]]
        e1, e2 = v[self.tri[:, 1]] - a, v[self.tri[:, 2]] - a
        far, what = np.full(len(start), np.inf), np.full(len(start), -1)
        for i, (o, d) in enumerate(zip(start, way)):
            h = np.cross(d, e2)
            det = (e1 * h).sum(1)
            k = 1 / np.where(np.abs(det) > 1e-12, det, np.inf)
            s = o - a
            u, q = (s * h).sum(1) * k, np.cross(s, e1)
            w, t = (q @ d) * k, (e2 * q).sum(1) * k
            hit = (u >= -1e-6) & (w >= -1e-6) & (u + w <= 1 + 1e-6) & (t > 1e-5) & (k != 0)
            if hit.any():
                j = np.where(hit, t, np.inf).argmin()
                far[i], what[i] = t[j], self.kind[j]
        return far, what


class Solid:
    """Collects parts. Each point carries a place, a normal, a pattern address and what it is made of."""

    def __init__(self):
        self.p, self.n, self.uv, self.part, self.tri, self.count = [], [], [], [], [], 0  # tri counts from the start of its own part

    def add(self, p, tri, uv, part, normal=None):
        p, tri = np.asarray(p, float), np.asarray(tri, int)
        if normal is None:
            normal = np.zeros_like(p)
            face = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])
            # points that share a place share a normal, so a shape that closes on itself shows no seam
            _, same = np.unique(p.round(6), axis=0, return_inverse=True)
            total = np.zeros((same.max() + 1, 3))
            for i in range(3):
                np.add.at(total, same.ravel()[tri[:, i]], face)
            normal = total[same.ravel()]
        self.p.append(p); self.n.append(unit(normal)); self.uv.append(np.asarray(uv, float)); self.part.append(np.full(len(p), part)); self.tri.append(tri)
        self.count += len(p)

    def grid(self, p, uv, part):
        """A sheet of points, rows by columns. The outside is where rows cross columns by the right hand."""
        r, c = p.shape[:2]
        i = np.arange((r - 1) * c).reshape(r - 1, c)[:, : c - 1].ravel()
        self.add(p.reshape(-1, 3), np.r_[np.c_[i, i + 1, i + c + 1], np.c_[i, i + c + 1, i + c]], uv.reshape(-1, 2), part)

    def mirrored(self):
        """The same again on his other side."""
        flip = np.array([-1, 1, 1])
        for p, n, uv, part, tri in list(zip(self.p, self.n, self.uv, self.part, self.tri)):
            self.p.append(p * flip); self.n.append(n * flip); self.uv.append(uv); self.part.append(part)
            self.tri.append(tri[:, ::-1])
            self.count += len(p)

    def arrays(self):
        start = np.cumsum([0] + [len(p) for p in self.p])
        return np.vstack(self.p), np.vstack(self.n), np.vstack(self.uv), np.concatenate(self.part), np.vstack([t + i for t, i in zip(self.tri, start)])


def rounded(corners, radius, steps=5):
    """A line through corners, with each inner corner rounded off."""
    c = np.asarray(corners, float)
    radius = np.broadcast_to(radius, len(c))
    out = [c[0]]
    for i in range(1, len(c) - 1):
        a, b = unit(c[i - 1] - c[i]), unit(c[i + 1] - c[i])
        r = min(radius[i], 0.49 * np.linalg.norm(c[i - 1] - c[i]), 0.49 * np.linalg.norm(c[i + 1] - c[i]))
        for t in np.linspace(0, 1, steps):
            out.append((1 - t) ** 2 * (c[i] + a * r) + 2 * t * (1 - t) * c[i] + t * t * (c[i] + b * r))
    return np.array(out + [c[-1]])


def sky(points, normals, clouds, pick, ways=140, cell=0.0045):
    """How much open sky each point sees past the clouds, 0 to 1. One answer for each cloud set."""
    seen, total = [np.zeros(len(points)) for _ in clouds], np.zeros(len(points))
    mid = points[pick].mean(0)
    for i in range(ways):
        z = 1 - 2 * (i + 0.5) / ways
        a = i * 2.399963
        d = np.array([np.cos(a) * np.sqrt(1 - z * z), z, np.sin(a) * np.sqrt(1 - z * z)])
        s = unit(np.cross(d, [0.3, 0.1, 0.9] if abs(d[2]) < 0.9 else [1, 0, 0]))
        flat, g = np.c_[s, np.cross(d, s)], int(1.6 / cell)
        at = lambda p: (((p - mid) @ flat + 0.8) / cell).astype(int).clip(0, g - 1) @ [1, g]
        w = np.clip(normals @ d, 0, 1)
        p = points + normals * 0.008
        here, depth = at(p), p @ d
        total += w
        top = np.full(g * g, -9.0)
        for k, cloud in enumerate(clouds):
            np.maximum.at(top, at(cloud), cloud @ d)
            seen[k] += w * np.clip(1 - (top[here] - depth - 0.006) / 0.012, 0, 1)
    return [s / np.maximum(total, 1e-6) for s in seen]


def scatter(p, tri, count, seed=1):
    """Points spread evenly over a surface."""
    rng = np.random.default_rng(seed)
    a, b, c = p[tri[:, 0]], p[tri[:, 1]], p[tri[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    i, r = rng.choice(len(tri), count, p=area / area.sum()), rng.random((count, 2))
    r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]
    return a[i] * (1 - r.sum(1))[:, None] + b[i] * r[:, :1] + c[i] * r[:, 1:]


def save(name, bone, solid, him, rides=None):
    """Writes the piece as a standard glTF, with the shade it drops on him alongside."""
    p, n, uv, part, tri = solid.arrays()
    assert len(p) < 65536
    v, normal = him.points(), np.vstack([him.body_normal, np.zeros_like(him.poses["rest"])])
    face = him.tri[him.tri.min(1) >= len(him.body)]
    for i in range(3):
        np.add.at(normal, face[:, i], np.cross(v[face[:, 1]] - v[face[:, 0]], v[face[:, 2]] - v[face[:, 0]]))
    normal = unit(normal)
    skin, gear = scatter(v, him.tri, 300_000), scatter(p, tri, 260_000, 2)
    alone, dressed = sky(np.vstack([v, p]), np.vstack([normal, n]), [skin, gear], np.arange(len(v), len(v) + len(p)))
    near = np.linalg.norm(v - p.mean(0), axis=1) < 0.6
    dark = np.where(near, np.clip(dressed[: len(v)] / np.maximum(alone[: len(v)], 0.05), 0, 1), 1) ** 0.8
    own = 0.25 + 0.75 * np.clip(dressed[len(v) :] * 1.2, 0, 1) ** 0.8

    def pressed(shade):
        i = np.where(shade < 0.985)[0]
        return np.c_[i, (shade[i] * 65535).round()].astype("u2")

    lo, size = p.min(0), float((p.max(0) - p.min(0)).max())
    arrays = {
        "POSITION": (np.c_[np.round((p - lo) / size * 65535), np.zeros(len(p))].astype("u2"), "VEC3", 5123, 8, True),
        "NORMAL": (np.c_[np.round(n * 127), np.zeros(len(p))].astype("i1"), "VEC3", 5120, 4, True),
        "TEXCOORD_0": (uv.astype("f4"), "VEC2", 5126, 8, False),
        # red is how much sky a point sees, green what it is made of
        "COLOR_0": (np.c_[(own * 255).round(), part * 20, np.zeros(len(p)), np.full(len(p), 255)].astype("u1"), "VEC4", 5121, 4, True),
    }
    blob, views, accs = b"", [], []

    def put(a, kind, comp, stride=None, normalized=False, target=None, **more):
        nonlocal blob
        blob += b"\0" * (-len(blob) % 4)
        data = np.ascontiguousarray(a).tobytes()
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), **({"target": target} if target else {}), **({"byteStride": stride} if stride else {})})
        accs.append({"bufferView": len(views) - 1, "componentType": comp, "count": len(a), "type": kind, **({"normalized": True} if normalized else {}), **more})
        blob += data
        return len(accs) - 1

    bounds = arrays["POSITION"][0][:, :3]
    attributes = {k: put(a, kind, comp, stride, norm, 34962, **({"min": bounds.min(0).tolist(), "max": bounds.max(0).tolist()} if k == "POSITION" else {})) for k, (a, kind, comp, stride, norm) in arrays.items()}
    index = put(tri.astype("u2").ravel(), "SCALAR", 5123, target=34963)
    shade = {k: put(pressed(s), "VEC2", 5123) for k, s in (("body", dark[: len(him.body)]), ("face", dark[len(him.body) :]))}
    doc = {
        "asset": {"version": "2.0", "generator": "studigo scripts/character"}, "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": [{"name": name, "mesh": 0, "translation": lo.tolist(), "scale": [size] * 3}],
        "meshes": [{"name": name, "primitives": [{"attributes": attributes, "indices": index}]}],
        "accessors": accs, "bufferViews": views,
        "extras": {"bone": bone, **({"rides": rides} if rides else {}), "shade": shade, "made_for": [len(him.body), len(him.poses["rest"])]},
    }
    blob += b"\0" * (-len(blob) % 4)
    doc["buffers"] = [{"byteLength": len(blob)}]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    (shipped / "gear").mkdir(exist_ok=True)
    with open(shipped / f"gear/{name}.glb", "wb") as o:
        o.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(text) + 8 + len(blob)) + struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(blob), 0x004E4942) + blob)
    print(f"{name}.glb", len(p), "points", len(tri), "triangles", 28 + len(text) + len(blob), "bytes")
