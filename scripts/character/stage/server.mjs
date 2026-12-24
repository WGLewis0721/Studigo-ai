// Serves the character on a bare page, and turns frames the page draws into clips.
//   node scripts/character/stage/server.mjs [port] [output folder]
// Needs ffmpeg for recording. Uses the shipped renderer and the shipped files.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../../..");
const port = Number(process.argv[2] ?? 4178), out = path.resolve(process.argv[3] ?? "character-stage");
const folders = { "/src/": path.join(root, "packages/character/src"), "/asset/": path.join(root, "apps/web/public/mascot/character"), "/": here };
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".ts": "text/javascript", ".glb": "model/gltf-binary", ".bin": "application/octet-stream", ".mp3": "audio/mpeg", ".json": "application/json" };
fs.mkdirSync(out, { recursive: true });
const clips = new Map(), sounds = new Map();

http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost"), q = url.searchParams, name = (q.get("name") ?? "").replace(/[^\w.-]/g, "");
  const done = (code, text = "") => { res.writeHead(code, { "content-type": "text/plain" }); res.end(text); };
  if (req.method === "POST") {
    const parts = [];
    req.on("data", (d) => parts.push(d)).on("end", () => {
      const data = Buffer.concat(parts);
      if (url.pathname === "/still") { fs.writeFileSync(path.join(out, name), data); return done(200); }
      if (url.pathname === "/frame") {
        let clip = clips.get(name);
        if (!clip) {
          const [w, h, fps, size] = ["w", "h", "fps", "size"].map((k) => String(Number(q.get(k))));
          const p = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-r", fps, "-i", "-", "-vf", `vflip,scale=${size}:-2:flags=lanczos`, "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(out, `${name}.mp4`)], { stdio: ["pipe", "inherit", "inherit"] });
          clips.set(name, (clip = p));
        }
        return clip.stdin.write(data) ? done(200) : clip.stdin.once("drain", () => done(200));
      }
      if (url.pathname === "/sound") { sounds.set(name, { data, rate: Number(q.get("rate")) }); return done(200); }
      if (url.pathname === "/end") {
        const clip = clips.get(name);
        clips.delete(name);
        if (!clip) return done(404);
        clip.on("close", async (code) => {
          const sound = sounds.get(name), film = path.join(out, `${name}.mp4`), silent = path.join(out, `${name}.silent.mp4`);
          sounds.delete(name);
          if (code || !sound) return done(code ? 500 : 200);
          // Windows can hold a new file for a moment while it is scanned
          for (let tries = 0; ; tries++) try { fs.renameSync(film, silent); break; } catch (e) { if (tries > 20) return done(500); await new Promise((r) => setTimeout(r, 100)); }
          const mix = spawn("ffmpeg", ["-y", "-loglevel", "error", "-i", silent, "-f", "f32le", "-ar", String(sound.rate), "-ac", "1", "-i", "-", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", film], { stdio: ["pipe", "inherit", "inherit"] });
          mix.on("close", (bad) => { fs.rmSync(silent, { force: true }); done(bad ? 500 : 200); });
          mix.stdin.end(sound.data);
        });
        return clip.stdin.end();
      }
      if (url.pathname === "/log") { console.log(data.toString()); return done(200); }
      done(404);
    });
    return;
  }
  const at = url.pathname === "/" ? "/index.html" : url.pathname, key = Object.keys(folders).find((k) => at.startsWith(k)), file = path.join(folders[key], decodeURIComponent(at.slice(key.length)));
  if (!file.startsWith(folders[key]) || !fs.existsSync(file)) return done(404);
  const data = fs.readFileSync(file), ext = path.extname(file);
  res.writeHead(200, { "content-type": types[ext] ?? "application/octet-stream", "cache-control": "no-store" });
  res.end(ext === ".ts" ? stripTypeScriptTypes(data.toString()) : data);
}).listen(port, "127.0.0.1", () => console.log(`stage on http://localhost:${port}, clips in ${out}`));
