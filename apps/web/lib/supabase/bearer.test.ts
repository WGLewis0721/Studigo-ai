import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { readBearer } from "../bearer-auth";
import { clientFor } from "./bearer";

/** A stand-in for the sign-in server: one token is real. */
async function withServer(run: (url: string, seen: string[]) => Promise<void>) {
  const seen: string[] = [], server = createServer((request, response) => {
    seen.push(`${request.url?.split("?")[0]} ${request.headers.authorization}`);
    const real = request.headers.authorization === "Bearer real-token";
    response.writeHead(real ? 200 : 401, { "content-type": "application/json" });
    response.end(JSON.stringify(real ? request.url?.startsWith("/rest") ? [] : { id: "u1", aud: "authenticated" } : { code: 401, msg: "invalid JWT" }));
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  try { await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen); } finally { server.closeAllConnections(); server.close(); }
}

test("the token in the request says who is asking, and every read is made as them", () => withServer(async (url, seen) => {
  const client = clientFor(url, "anon", "real-token");
  assert.equal((await client.auth.getUser()).data.user?.id, "u1");
  await client.from("study_rooms").select("id");
  assert.deepEqual(seen, ["/auth/v1/user Bearer real-token", "/rest/v1/study_rooms Bearer real-token"]);
}));

test("a token that is not real is nobody", () => withServer(async (url) => {
  assert.equal((await clientFor(url, "anon", "made-up").auth.getUser()).data.user, null);
}));

test("a header that is not a token is nobody, and never the person the cookies belong to", () => withServer(async (url) => {
  for (const header of ["Basic abc", "Bearer ", "Bearer two words", "real-token"]) assert.equal(readBearer(header).kind, "invalid");
  assert.equal((await clientFor(url, "anon", null).auth.getUser()).data.user, null);
}));
