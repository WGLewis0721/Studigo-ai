// Puts Studigo's own files, and the drawings that are painted in skins, inside the app. They are copied
// from the website's folder, so there is one of each. Runs by itself before every bundle and does nothing when nothing changed.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url)), web = join(here, "../../web"), out = join(here, "../src/packed");
const him = join(web, "public/mascot/character"), bases = join(web, "public/play/bases");
const list = (folder) => readdirSync(join(him, folder)).map((name) => `${folder}/${name}`);
const parts = ["studigo.glb", "studigo-face.bin", ...list("gear"), ...list("voice")];
/** Only what a phone paints: gems, and the gear he can put on. */
const drawn = [...readFileSync(join(web, "lib/skins.ts"), "utf8").matchAll(/(\w+): \{ name: "[^"]+", kind: "gem"/g)].map((match) => match[1]).concat("goggles");
if (drawn.length < 2) throw new Error("No gems found in lib/skins.ts.");
export const SIZE = 144;

const sources = [...parts.map((name) => join(him, name)), ...drawn.map((name) => join(bases, `${name}.webp`)), fileURLToPath(import.meta.url)];
const newest = Math.max(...sources.map((file) => statSync(file).mtimeMs)), made = ["character.json", "drawings.json"].map((name) => join(out, name));
if (!made.every((file) => existsSync(file) && statSync(file).mtimeMs > newest)) {
  mkdirSync(out, { recursive: true });
  writeFileSync(made[0], JSON.stringify(Object.fromEntries(parts.map((name) => [name, readFileSync(join(him, name)).toString("base64")]))));
  const pixels = await Promise.all(drawn.map(async (name) => [name, deflateRawSync(await sharp(join(bases, `${name}.webp`)).resize(SIZE, SIZE).ensureAlpha().raw().toBuffer(), { level: 9 }).toString("base64")]));
  writeFileSync(made[1], JSON.stringify({ size: SIZE, pixels: Object.fromEntries(pixels) }));
  console.log(`Packed ${parts.length} character files and ${drawn.length} drawings.`);
}
