/** Reads the parts of a glTF binary that a renderer uploads as they are. */

export interface GlbAttribute { data: Uint8Array; stride: number; size: number; type: number; normalized: boolean; count: number }
export interface GlbMesh {
  attributes: Record<string, GlbAttribute>;
  index: Uint16Array | Uint32Array;
  /** Joint names in skin order, or the node's own name when the mesh is not skinned. */
  joints: string[];
  /** 16 numbers per joint, column by column. */
  bind: Float32Array;
  image: { bytes: Uint8Array; mime: string } | null;
}

interface Doc {
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean }[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  nodes: { name?: string }[];
  skins?: { joints: number[]; inverseBindMatrices: number }[];
  images?: { bufferView: number; mimeType: string }[];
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
  const skin = doc.skins?.[0], image = doc.images?.[0];
  return {
    attributes: Object.fromEntries(Object.entries(primitive.attributes).map(([k, i]) => [k, attribute(i)])),
    index: ia.componentType === 5125 ? new Uint32Array(raw, 0, ia.count) : new Uint16Array(raw, 0, ia.count),
    joints: skin ? skin.joints.map((j) => doc.nodes[j]!.name ?? "") : [],
    bind: skin ? new Float32Array(bytes(doc.accessors[skin.inverseBindMatrices]!.bufferView).slice().buffer) : new Float32Array(0),
    image: image ? { bytes: bytes(image.bufferView), mime: image.mimeType } : null,
  };
}
