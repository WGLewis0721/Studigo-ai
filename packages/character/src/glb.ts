/** Reads the parts of a glTF binary that a renderer uploads as they are. */

export interface GlbAttribute { data: Uint8Array; stride: number; size: number; type: number; normalized: boolean; count: number }
/** A piece on his forehead gives when his brows push it: it turns up to `turn` radians about a line through `pivot` (height, depth), none of it behind `from` and all of it past `to`. */
export interface Rides { pivot: readonly [number, number]; from: number; to: number; turn: number }
export interface GlbMesh {
  attributes: Record<string, GlbAttribute>;
  index: Uint16Array | Uint32Array;
  /** Joint names in skin order, or the node's own name when the mesh is not skinned. */
  joints: string[];
  /** 16 numbers per joint, column by column. */
  bind: Float32Array;
  images: { bytes: Uint8Array; mime: string }[];
  /** Where the points of an unskinned mesh go: they are stored in a unit box. */
  place: { move: readonly number[]; scale: number };
  /** Set on something he wears: the bone that carries it, and the shade it drops on the points of his body and face, as pairs of point and share. */
  worn: { bone: string; rides: Rides | null; madeFor: readonly number[]; shade: { body: Uint16Array; face: Uint16Array } } | null;
}

interface Doc {
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean }[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  nodes: { name?: string; translation?: number[]; scale?: number[] }[];
  skins?: { joints: number[]; inverseBindMatrices: number }[];
  images?: { bufferView: number; mimeType: string }[];
  extras?: { bone: string; rides?: Rides; made_for: number[]; shade: { body: number; face: number } };
}

const PARTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

export function readGlb(buffer: ArrayBuffer): GlbMesh {
  const head = new DataView(buffer);
  if (head.byteLength < 28 || head.getUint32(0, true) !== 0x46546c67) throw new Error("Not a glTF binary");
  const size = head.getUint32(12, true), base = 28 + size;
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size))) as Doc;
  const bytes = (view: number) => { const v = doc.bufferViews[view]!; return new Uint8Array(buffer, base + (v.byteOffset ?? 0), v.byteLength); };
  const attribute = (i: number): GlbAttribute => {
    const a = doc.accessors[i]!, n = PARTS[a.type]!;
    return { data: bytes(a.bufferView).subarray(a.byteOffset ?? 0), stride: doc.bufferViews[a.bufferView]!.byteStride ?? n * BYTES[a.componentType]!, size: n, type: a.componentType, normalized: a.normalized ?? false, count: a.count };
  };
  const primitive = doc.meshes[0]!.primitives[0]!, ia = doc.accessors[primitive.indices]!, raw = bytes(ia.bufferView).slice().buffer;
  const skin = doc.skins?.[0], x = doc.extras, pairs = (i: number) => new Uint16Array(bytes(doc.accessors[i]!.bufferView).slice().buffer);
  return {
    attributes: Object.fromEntries(Object.entries(primitive.attributes).map(([k, i]) => [k, attribute(i)])),
    index: ia.componentType === 5125 ? new Uint32Array(raw, 0, ia.count) : new Uint16Array(raw, 0, ia.count),
    joints: skin ? skin.joints.map((j) => doc.nodes[j]!.name ?? "") : [],
    bind: skin ? new Float32Array(bytes(doc.accessors[skin.inverseBindMatrices]!.bufferView).slice().buffer) : new Float32Array(0),
    images: (doc.images ?? []).map((image) => ({ bytes: bytes(image.bufferView), mime: image.mimeType })),
    place: { move: doc.nodes[0]!.translation ?? [0, 0, 0], scale: doc.nodes[0]!.scale?.[0] ?? 1 },
    worn: x ? { bone: x.bone, rides: x.rides ?? null, madeFor: x.made_for, shade: { body: pairs(x.shade.body), face: pairs(x.shade.face) } } : null,
  };
}
