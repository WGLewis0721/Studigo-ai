"""Writes the two files every platform loads.

studigo.glb is a standard skinned glTF of the body, readable by Blender, three.js
and game engines. studigo-face.bin holds the face patch and the influence of each
facial handle, which the shared solver in packages/character turns into geometry.
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

work, out = sys.argv[1:3]
face, built = np.load(f"{work}/face.npz", allow_pickle=True), np.load(f"{work}/body.npz")
normals, influence = np.load(f"{work}/normals.npz"), np.load(f"{work}/weights.npz")
bones = json.load(open(f"{work}/bones.json"))
V, F, UV, body_normal = built["v"], built["f"], built["uv"], built["normal"]
P, T, nb = face["pos"], face["tri"], len(face["border_body"])


# --- how much sky each point sees, for soft shadow in folds and under the chin --
rng = np.random.default_rng(3)
allv = np.vstack([V, P])
allf = np.vstack([F, T + len(V)])
alln = np.vstack([body_normal, normals["face"]])
area = np.linalg.norm(np.cross(allv[allf[:, 1]] - allv[allf[:, 0]], allv[allf[:, 2]] - allv[allf[:, 0]]), axis=1)
pick = rng.choice(len(allf), 600_000, p=area / area.sum())
b = rng.random((len(pick), 2))
b[b.sum(1) > 1] = 1 - b[b.sum(1) > 1]
cloud = allv[allf[pick, 0]] * (1 - b.sum(1))[:, None] + allv[allf[pick, 1]] * b[:, :1] + allv[allf[pick, 2]] * b[:, 1:]
seen, total = np.zeros(len(allv)), np.zeros(len(allv))
N, G = 160, 300
for i in range(N):
    z = 1 - 2 * (i + 0.5) / N
    a = i * 2.399963
    d = np.array([np.cos(a) * np.sqrt(1 - z * z), z, np.sin(a) * np.sqrt(1 - z * z)])
    s = np.cross(d, [0.3, 0.1, 0.9] if abs(d[2]) < 0.9 else [1, 0, 0])
    s /= np.linalg.norm(s)
    u = np.cross(d, s)
    cell = lambda p: ((p @ np.c_[s, u] + [1.3, 1.3]) / 2.6 * G).astype(int).clip(0, G - 1) @ [1, G]
    top = np.full(G * G, -9.0)
    mid = cloud - [0, 0.8, 0]
    np.maximum.at(top, cell(mid), mid @ d)
    p = allv + alln * 0.012 - [0, 0.8, 0]
    w = np.clip(alln @ d, 0, 1)
    open_sky = np.clip(1 - (top[cell(p)] - p @ d - 0.012) / 0.02, 0, 1)
    seen += w * open_sky
    total += w
ao = np.clip(seen / np.maximum(total, 1e-6), 0, 1)
ao = np.clip(ao * 1.12, 0, 1) ** 0.8
link = np.vstack([allf[:, [0, 1]], allf[:, [1, 2]], allf[:, [2, 0]]])
for _ in range(3):
    acc, n = np.zeros(len(ao)), np.zeros(len(ao))
    np.add.at(acc, link[:, 0], ao[link[:, 1]]); np.add.at(n, link[:, 0], 1)
    ao = np.where(n > 0, 0.5 * ao + 0.5 * acc / np.maximum(n, 1), ao)
body_ao, face_ao = ao[: len(V)], ao[len(V) :]
face_ao[:nb] = body_ao[face["border_body"]]
# lid sockets and the mouth line are rebuilt live, so they must not carry baked shadow
print("sky seen, mean", ao.mean().round(3), "darkest", ao.min().round(3))

# --- body ------------------------------------------------------------------------
corner = np.c_[F.reshape(-1, 1), np.clip(UV.reshape(-1, 2) * 65535, 0, 65535).round().astype(int)]
key, index = np.unique(corner, axis=0, return_inverse=True)
index = index.ravel().astype("u2")
assert len(key) < 65536
v = key[:, 0]
lo, hi = V.min(0), V.max(0)
size = float((hi - lo).max())
q = lambda x, k: np.clip(np.round(x * k), -k, k)
pos = np.c_[np.round((V[v] - lo) / size * 65535), np.zeros(len(v))].astype("u2")
nor = np.c_[q(body_normal[v], 127), np.zeros(len(v))].astype("i1")
uvs = key[:, 1:].astype("u2")
joints = built["joints"][v].astype("u1")
w = np.round(built["weights"][v] * 255).astype(int)
w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)
# red is how much sky a point sees, green how far it is from the edge of an armhole, up to 5 cm, and blue whether
# it is on the vest
picture = np.asarray(Image.open(f"{work}/colour.png").convert("RGB")).astype(int)
at = (UV.reshape(-1, 2).clip(0, 0.99999) * picture.shape[0]).astype(int)
green = picture[at[:, 1], at[:, 0], 1] > picture[at[:, 1], at[:, 0], 0]
vest = np.bincount(F.ravel(), green, len(V)) / np.maximum(np.bincount(F.ravel(), minlength=len(V)), 1)
shade = np.c_[body_ao[v], built["hem"][v] * 20, vest[v], np.ones(len(v))]
shade = (shade.clip(0, 1) * 255).round().astype("u1")


def packed(name, quality, size=None):
    picture = Image.open(f"{work}/{name}.png").convert("RGB")
    if size:
        picture = picture.resize((size, size), Image.LANCZOS)
    out = io.BytesIO()
    picture.save(out, "WEBP", quality=quality, method=6)
    print(name, len(out.getvalue()), "bytes")
    return out.getvalue()


pictures = [packed("colour", 84), packed("relief", 88, 1024), packed("thread", 90)]

blob, views, accs = b"", [], []


def view(data, target=None, stride=None):
    global blob
    blob += b"\0" * (-len(blob) % 4)
    entry = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)}
    if target:
        entry["target"] = target
    if stride:
        entry["byteStride"] = stride
    views.append(entry)
    blob += data
    return len(views) - 1


def accessor(a, kind, comp, stride=None, normalized=False, target=34962, **extra):
    accs.append({"bufferView": view(np.ascontiguousarray(a).tobytes(), target, stride), "componentType": comp, "count": len(a), "type": kind, **({"normalized": True} if normalized else {}), **extra})
    return len(accs) - 1


attributes = {
    "POSITION": accessor(pos, "VEC3", 5123, 8, True, min=pos[:, :3].min(0).tolist(), max=pos[:, :3].max(0).tolist()),
    "NORMAL": accessor(nor, "VEC3", 5120, 4, True),
    "TEXCOORD_0": accessor(uvs, "VEC2", 5123, 4, True),
    "JOINTS_0": accessor(joints, "VEC4", 5121, 4),
    "WEIGHTS_0": accessor(w.astype("u1"), "VEC4", 5121, 4, True),
    "COLOR_0": accessor(shade, "VEC4", 5121, 4, True),
}
indices = accessor(index, "SCALAR", 5123, target=34963)
# positions are stored in a unit box, so the bind matrices put them back at full size
bind = np.zeros((len(bones), 16), "f4")
for i, bone in enumerate(bones):
    m = np.eye(4) * size
    m[:3, 3] = lo - np.array(bone["at"])
    m[3, 3] = 1
    bind[i] = m.T.ravel()
inverse = accessor(bind, "MAT4", 5126, target=None)
at = [np.array(bone["at"]) for bone in bones]
nodes = []
for i, bone in enumerate(bones):
    p = bone["parent"]
    node = {"name": bone["name"], "translation": (at[i] - (at[p] if p >= 0 else 0)).round(6).tolist()}
    kids = [k for k, x in enumerate(bones) if x["parent"] == i]
    if kids:
        node["children"] = kids
    nodes.append(node)
nodes.append({"name": "Studigo", "mesh": 0, "skin": 0})
doc = {
    "asset": {"version": "2.0", "generator": "studigo scripts/character"},
    "extensionsUsed": ["KHR_mesh_quantization", "EXT_texture_webp"], "extensionsRequired": ["KHR_mesh_quantization", "EXT_texture_webp"],
    "scene": 0, "scenes": [{"nodes": [0, len(bones)]}], "nodes": nodes,
    "skins": [{"joints": list(range(len(bones))), "skeleton": 0, "inverseBindMatrices": inverse}],
    "meshes": [{"name": "body", "primitives": [{"attributes": attributes, "indices": indices, "material": 0}]}],
    "materials": [{"name": "body", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 1}, "metallicFactor": 1, "roughnessFactor": 1}}],
    "textures": [{"sampler": 0, "extensions": {"EXT_texture_webp": {"source": i}}} for i in range(2)], "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
    # the embroidery is not a standard glTF map, so only our own renderer sews it on
    "images": [{"name": name, "mimeType": "image/webp", "bufferView": view(data)} for name, data in zip(("colour", "relief", "embroidery"), pictures)],
    "accessors": accs, "bufferViews": views,
}
blob += b"\0" * (-len(blob) % 4)
doc["buffers"] = [{"byteLength": len(blob)}]
text = json.dumps(doc, separators=(",", ":")).encode()
text += b" " * (-len(text) % 4)
with open(f"{out}/studigo.glb", "wb") as o:
    o.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(text) + 8 + len(blob)))
    o.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
    o.write(struct.pack("<II", len(blob), 0x004E4942) + blob)
print("studigo.glb", len(v), "vertices", len(F), "triangles", 12 + 16 + len(text) + len(blob), "bytes")

# --- face ---------------------------------------------------------------------------
X = influence["X"]
start, who, much = [0], [], []
for k in range(X.shape[1]):
    i = np.where(np.abs(X[:, k]) > 0.003)[0]
    who.append(i); much.append(X[i, k]); start.append(start[-1] + len(i))
blobs = {
    "map": face["map"].astype("f4"),
    "normal": q(normals["face"], 32767).astype("i2"),
    "colour": (np.clip(face["colour"], 0, 1) * 255).round().astype("u1"),
    "sky": (face_ao * 255).round().astype("u1"),
    "weightStart": np.array(start, "u4"), "weightIndex": np.concatenate(who).astype("u2"), "weight": np.round(np.concatenate(much) * 16384).astype("i2"),
    "tri": T.astype("u2"), "mid": face["mid"].astype("u2"), "midlow": face["midlow"].astype("u2"), "rimL": face["rim_l"].astype("u2"), "rimR": face["rim_r"].astype("u2"),
}
meta = {"handles": [str(x) for x in influence["names"]], "count": len(P), "border": nb, "views": {}}
data = b""
for name, a in blobs.items():
    data += b"\0" * (-len(data) % 4)
    meta["views"][name] = [len(data), int(a.size), a.dtype.str[1:]]
    data += np.ascontiguousarray(a).tobytes()
text = json.dumps(meta, separators=(",", ":")).encode()
text += b" " * (-len(text) % 4)
with open(f"{out}/studigo-face.bin", "wb") as o:
    o.write(struct.pack("<I", len(text)) + text + data)
print("studigo-face.bin", len(P), "vertices", len(T), "triangles", 4 + len(text) + len(data), "bytes")
