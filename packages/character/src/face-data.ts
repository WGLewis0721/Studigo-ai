export interface FaceData {
  handles: string[];
  count: number;
  border: number;
  /** azimuth, elevation, radius about HEAD, per vertex */
  map: Float32Array;
  normal: Float32Array;
  colour: Float32Array;
  /** how much open sky each vertex sees, 0 to 1 */
  sky: Float32Array;
  /** per handle: which vertices it moves, and how much */
  influence: { index: Uint16Array; weight: Float32Array }[];
  tri: Uint16Array;
  mid: Uint16Array;
  midlow: Uint16Array;
  rimL: Uint16Array;
  rimR: Uint16Array;
}

/** Centre of the spherical address space the face is built in, in model units. */
export const HEAD = [0, 1.17, 0.25] as const;

const TYPES = { f4: Float32Array, u4: Uint32Array, u2: Uint16Array, i2: Int16Array, u1: Uint8Array } as const;
type View = [offset: number, length: number, type: keyof typeof TYPES];

/** Reads studigo-face.bin, written by scripts/character/export.py. */
export function decodeFace(buffer: ArrayBuffer): FaceData {
  const size = new DataView(buffer).getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as {
    handles: string[]; count: number; border: number; views: Record<string, View>;
  };
  const read = (name: string) => {
    const view = meta.views[name];
    if (!view) throw new Error(`Face asset has no ${name}`);
    const [offset, length, type] = view, Type = TYPES[type];
    return new Type(buffer, 4 + size + offset, length);
  };
  const scaled = (name: string, by: number) => Float32Array.from(read(name), (x) => x / by);
  const u = (name: string) => Uint16Array.from(read(name));
  const start = read("weightStart"), index = u("weightIndex"), weight = scaled("weight", 16384);
  return {
    handles: meta.handles, count: meta.count, border: meta.border,
    map: Float32Array.from(read("map")), normal: scaled("normal", 32767), colour: scaled("colour", 255), sky: scaled("sky", 255),
    influence: meta.handles.map((_, k) => ({ index: index.subarray(start[k], start[k + 1]), weight: weight.subarray(start[k], start[k + 1]) })),
    tri: u("tri"), mid: u("mid"), midlow: u("midlow"), rimL: u("rimL"), rimR: u("rimR"),
  };
}
