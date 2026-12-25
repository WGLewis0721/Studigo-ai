// Films scenes from scenes.mjs with the shipped renderer, in a headless browser. Made for GitHub Actions.
//   node scripts/character/stage/render.mjs <output folder> <scene group> [more groups]
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { SCENES } from "./scenes.mjs";

const [out, ...groups] = process.argv.slice(2), port = 4178;
const unknown = groups.filter((g) => !SCENES[g]);
if (!out || !groups.length || unknown.length) throw new Error(`Name an output folder and scene groups. ${unknown.length ? `Unknown: ${unknown}. ` : ""}Known: ${Object.keys(SCENES).join(", ")}`);

const server = spawn(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), "server.mjs"), String(port), out], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise((ready, failed) => { server.stdout.once("data", ready); server.once("exit", (code) => failed(new Error(`The stage stopped with code ${code}`))); });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  const page = await browser.newPage(), problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.setDefaultTimeout(0);
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => document.title === "Stage ready", null, { timeout: 60_000 }).catch(() => { throw new Error(`The stage did not start. ${problems.join(" | ")}`); });
  for (const group of groups) for (const scene of SCENES[group]) {
    const started = Date.now();
    await page.evaluate((s) => window.film(s), scene);
    console.log(`${scene.name}: ${scene.seconds} s filmed in ${Math.round((Date.now() - started) / 1000)} s`);
  }
  if (problems.length) throw new Error(problems.join("\n"));
} finally {
  await browser.close();
  server.kill();
}
