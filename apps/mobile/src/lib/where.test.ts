import assert from "node:assert/strict";
import test from "node:test";
import { placeFor } from "./where";

test("every link the server sends has a place in the app", () => {
  assert.equal(placeFor("/app"), "/");
  assert.equal(placeFor("/app/new"), "/new");
  assert.deepEqual(placeFor("/app/rooms/r1"), { pathname: "/class/[roomId]", params: { roomId: "r1" } });
  assert.deepEqual(placeFor("/app/rooms/r1?mode=materials"), { pathname: "/class/[roomId]/bag", params: { roomId: "r1" } });
  assert.deepEqual(placeFor("/app/rooms/r1?mode=quiz&topic=t1"), { pathname: "/class/[roomId]/quiz", params: { roomId: "r1", topic: "t1" } });
  assert.deepEqual(placeFor("/app/rooms/r1?mode=learn&topic=t1"), { pathname: "/class/[roomId]/lesson", params: { roomId: "r1", topic: "t1" } });
  assert.deepEqual(placeFor("/app/rooms/r1?mode=coach"), { pathname: "/class/[roomId]/talk", params: { roomId: "r1" } });
  assert.deepEqual(placeFor("/app/rooms/r1?mode=test"), { pathname: "/class/[roomId]/test", params: { roomId: "r1" } });
  assert.deepEqual(placeFor("/app/rooms/r1?mode=quiz"), { pathname: "/class/[roomId]/quiz", params: { roomId: "r1" } });
  assert.deepEqual(placeFor("https://elsewhere.example/app"), "/");
});
