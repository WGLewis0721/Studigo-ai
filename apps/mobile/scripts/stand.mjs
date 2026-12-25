// Stands between the app and Studigo while the app is being tried out.
//
//   node scripts/stand.mjs            serves dist/ (the app as a web page) and passes everything else on,
//                                     writing down each answer in $RECORD once POST /__reset has been called
//   node scripts/stand.mjs replay     gives the written-down answers back in the same order, so the app can be
//                                     tried on a Mac that has no Studigo running. Synthetic test data only.
import { createServer } from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const port = Number(process.env.PORT ?? 8099), file = process.env.RECORD ?? "record.json", replay = process.argv[2] === "replay";
const studigo = process.env.STUDIGO_URL ?? "http://127.0.0.1:3001", supabase = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const dist = fileURLToPath(new URL("../dist", import.meta.url)), TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".ico": "image/x-icon" };
let record = replay ? JSON.parse(readFileSync(file, "utf8")) : null, given = {};

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const body = async (request) => { const parts = []; for await (const part of request) parts.push(part); return Buffer.concat(parts); };
const same = (method, path) => `${method} ${path.split("?")[0]}`;
/** A sign-in that was written down must not look as if it ran out in the meantime. */
const fresh = (text) => text.includes('"expires_at"') ? JSON.stringify({ ...JSON.parse(text), expires_in: 86_400, expires_at: Math.floor(Date.now() / 1000) + 86_400 }) : text;

createServer(async (request, response) => {
  const { method, url } = request, sent = await body(request);
  const end = (status, headers, data) => { response.writeHead(status, { ...cors, ...headers }); response.end(data); };
  try {
    if (method === "OPTIONS") return end(204, {});
    if (url === "/__reset") { given = {}; if (!replay) record = {}; return end(200, {}, "ok"); }
    const far = url.startsWith("/sb/") ? supabase + url.slice(3) : url.startsWith("/api/") ? studigo + url : null;
    if (!far) {
      const path = normalize(decodeURIComponent(url.split("?")[0])), wanted = join(dist, path), found = wanted.startsWith(dist) && extname(path) && existsSync(wanted) ? wanted : join(dist, "index.html");
      return end(200, { "content-type": TYPES[extname(found)] ?? "application/octet-stream" }, readFileSync(found));
    }
    const key = same(method, url);
    if (replay) {
      const answers = record[key];
      if (!answers) { console.log(`not written down: ${key}`); return end(404, { "content-type": "application/json" }, '{"error":"Not found"}'); }
      const at = given[key] = (given[key] ?? -1) + 1, answer = answers[Math.min(at, answers.length - 1)];
      console.log(`${key} #${at + 1} of ${answers.length}`);
      return end(answer.status, { "content-type": answer.type }, fresh(answer.text));
    }
    const { host: _host, connection: _connection, "content-length": _length, "accept-encoding": _encoding, ...headers } = request.headers;
    const answer = await fetch(far, { method, headers, body: ["GET", "HEAD"].includes(method) ? undefined : sent, redirect: "manual" });
    const data = Buffer.from(await answer.arrayBuffer()), type = answer.headers.get("content-type") ?? "application/json";
    if (record) { (record[key] ??= []).push({ status: answer.status, type, text: data.toString("utf8") }); writeFileSync(file, JSON.stringify(record)); }
    end(answer.status, { "content-type": type }, answer.status === 204 ? undefined : data);
  } catch (error) { console.log(`${method} ${url}: ${error.message}`); end(502, {}, "unreachable"); }
}).listen(port, process.env.HOST ?? "0.0.0.0", () => console.log(`${replay ? "Replaying" : "Standing"} on ${port}`));
