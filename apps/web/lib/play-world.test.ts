import assert from "node:assert/strict";
import test from "node:test";
import { ISLANDS, islandsFor } from "./play-world";
import { SOUNDS } from "./play-sound";

const room = (id: string, day: number) => ({ id, created_at: `2026-01-${String(day).padStart(2, "0")}T00:00:00Z` });

test("the first eight classes all get different islands", () => {
  const rooms = Array.from({ length: 8 }, (_, i) => room(`room-${i}`, i + 1));
  assert.equal(new Set(Object.values(islandsFor(rooms))).size, ISLANDS.length);
});

test("a class keeps its island when newer classes arrive, in any order", () => {
  const rooms = Array.from({ length: 5 }, (_, i) => room(`room-${i}`, i + 1));
  const before = islandsFor(rooms);
  const after = islandsFor([room("newest", 20), ...rooms.slice().reverse()]);
  for (const { id } of rooms) assert.equal(after[id], before[id]);
});

test("a ninth class still gets an island", () => {
  const rooms = Array.from({ length: 12 }, (_, i) => room(`room-${i}`, i + 1));
  const islands = islandsFor(rooms);
  assert.equal(Object.keys(islands).length, 12);
  assert.ok(Object.values(islands).every((name) => ISLANDS.includes(name)));
});

test("every sound is short, only a new gem rings on, and a miss is quieter than a hit", () => {
  const ends = (name: keyof typeof SOUNDS) => Math.max(...SOUNDS[name].map((n) => n.at + n.long));
  const loudest = (name: keyof typeof SOUNDS) => Math.max(...SOUNDS[name].map((n) => n.loud));
  for (const name of Object.keys(SOUNDS) as Array<keyof typeof SOUNDS>) assert.ok(ends(name) <= (name === "gem" ? 1.5 : 0.8), name);
  assert.ok(loudest("notYet") < loudest("right"));
});
