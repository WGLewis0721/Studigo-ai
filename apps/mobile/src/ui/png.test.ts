import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { fromBase64, png, toBase64 } from "./png";

test("text and bytes turn into each other", () => {
  for (const length of [0, 1, 2, 3, 4, 255, 1000]) {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 11) & 255);
    assert.equal(toBase64(bytes), Buffer.from(bytes).toString("base64"));
    assert.deepEqual(fromBase64(toBase64(bytes)), bytes);
  }
});

test("a painted picture opens as the same pixels", async () => {
  const pixels = Uint8Array.from({ length: 12 * 7 * 4 }, (_, i) => (i * 53) & 255);
  const { data, info } = await sharp(png(pixels, 12, 7)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height], [12, 7]);
  assert.deepEqual(new Uint8Array(data), pixels);
});
