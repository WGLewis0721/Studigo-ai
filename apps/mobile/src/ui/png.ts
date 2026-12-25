import { zlibSync } from "fflate";

let table: Uint32Array | null = null;
function crc(bytes: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff;
  for (const byte of bytes) c = table[(c ^ byte) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const word = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += ABC[word >> 18]! + ABC[(word >> 12) & 63]! + (i + 1 < bytes.length ? ABC[(word >> 6) & 63]! : "=") + (i + 2 < bytes.length ? ABC[word & 63]! : "=");
  }
  return out;
}
export function fromBase64(text: string): Uint8Array {
  const code = new Uint8Array(128);
  for (let i = 0; i < 64; i += 1) code[ABC.charCodeAt(i)] = i;
  const clean = text.replace(/=+$/, ""), out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  for (let i = 0, at = 0; i < clean.length; i += 4) {
    const word = (code[clean.charCodeAt(i)]! << 18) | (code[clean.charCodeAt(i + 1)]! << 12) | ((code[clean.charCodeAt(i + 2)] ?? 0) << 6) | (code[clean.charCodeAt(i + 3)] ?? 0);
    out[at++] = word >> 16; if (at < out.length) out[at++] = (word >> 8) & 255; if (at < out.length) out[at++] = word & 255;
  }
  return out;
}

/** Pixels as a picture. A phone has no canvas to paint on, and this needs nothing but numbers. */
export function png(pixels: Uint8Array | Uint8ClampedArray, width: number, height: number): Uint8Array {
  const rows = new Uint8Array(height * (width * 4 + 1));
  for (let y = 0; y < height; y += 1) rows.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const chunk = (name: string, data: Uint8Array) => {
    const out = new Uint8Array(data.length + 12), view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    for (let i = 0; i < 4; i += 1) out[4 + i] = name.charCodeAt(i);
    out.set(data, 8); view.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
    return out;
  };
  const head = new Uint8Array(13), view = new DataView(head.buffer);
  view.setUint32(0, width); view.setUint32(4, height); head.set([8, 6, 0, 0, 0], 8);
  const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlibSync(rows, { level: 1 })), chunk("IEND", new Uint8Array())];
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}
