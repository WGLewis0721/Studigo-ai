import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { REWARD_ITEMS, achievementKey } from "@studigo/learning";
import { MIRRORED, STAGE_POSES, WINDOW_POSES, type GazePose } from "./companion-logic";
import { stageSprite, windowSprite } from "./companion-outfit";
import { rewardsOn } from "./rewards-store";
import { itemLine, stampSignature, wardrobeFrom, wearingFor, wonLine } from "./wardrobe";

const topic = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const own = (n: number) => ({ kind: "achievement", key: achievementKey("own", topic(n)) });

test("an empty closet says how to win each thing", () => {
  const { items, wearing, toReveal } = wardrobeFrom([], null);
  assert.deepEqual([wearing, toReveal, items.some((item) => item.owned)], [null, [], false]);
  assert.equal(items[0]!.how, "Get a topic right on your own.");
  assert.equal(items.find((item) => item.id === "explorer")!.how, "Get 3 topics right on your own.");
});

test("the closet counts topics, and stops counting when there are enough", () => {
  const { items } = wardrobeFrom([own(1), own(2), { kind: "item", key: "goggles" }], null);
  const of = (id: string) => { const { owned, have, need } = items.find((item) => item.id === id)!; return [owned, have, need]; };
  assert.deepEqual([of("goggles"), of("explorer"), of("reader")], [[true, 1, 1], [false, 2, 3], [false, 0, 1]]);
});

test("a win is shown once, and he never wears what is not owned", () => {
  const ledger = [own(1), { kind: "item", key: "goggles" }];
  assert.deepEqual(wardrobeFrom(ledger, null).toReveal, ["goggles"]);
  assert.deepEqual(wardrobeFrom(ledger, { wearing: { head: "goggles" }, revealed: ["goggles"] }), { ...wardrobeFrom(ledger, null), wearing: "goggles", toReveal: [] });
  assert.equal(wardrobeFrom(ledger, { wearing: { head: "beret" }, revealed: null }).wearing, null);
  assert.deepEqual([wearingFor("reader"), wearingFor(null), wearingFor("crown")], [{ eyes: "reader" }, {}, {}]);
});

test("the room asks the server only when a stamp changes", () => {
  const fact = (earned: boolean) => ({ earned });
  const seen = (n: number, first: boolean, second = false) => ({ id: topic(n), canonical: { profile: { independent: fact(first), retained: fact(second), transfer: fact(false) } } });
  assert.equal(stampSignature([seen(1, false), { id: topic(2) }, { id: topic(3), canonical: null }]), "");
  assert.equal(stampSignature([seen(1, true), seen(2, true)]), stampSignature([seen(2, true), seen(1, true)]));
  assert.notEqual(stampSignature([seen(1, true)]), stampSignature([seen(1, true, true)]));
});

test("every item has something to say and a drawing for every pose", () => {
  const poses = [...new Set([...WINDOW_POSES, ...STAGE_POSES])].map((pose) => MIRRORED[pose as GazePose] ?? pose);
  for (const { id } of REWARD_ITEMS) {
    assert.ok(wonLine(id) && itemLine(id) !== itemLine(null), id);
    for (const pose of poses) assert.ok(existsSync(new URL(`../public${stageSprite(pose, id)}`, import.meta.url)), `${id} ${pose}`);
  }
  for (const pose of WINDOW_POSES) assert.ok(existsSync(new URL(`../public${windowSprite(MIRRORED[pose as GazePose] ?? pose)}`, import.meta.url)), pose);
  for (const pose of STAGE_POSES) assert.ok(existsSync(new URL(`../public${stageSprite(MIRRORED[pose as GazePose] ?? pose)}`, import.meta.url)), pose);
  for (const pose of STAGE_POSES) assert.ok(existsSync(new URL(`../public${stageSprite(MIRRORED[pose as GazePose] ?? pose, null, true)}`, import.meta.url)), `${pose} in the mirror`);
});

test("rewards need the learner profile, and stay off in production until both are set", () => {
  assert.equal(rewardsOn({ VERCEL_ENV: "production" }), false);
  assert.equal(rewardsOn({ VERCEL_ENV: "production", STUDIGO_REWARDS: "1" }), false);
  assert.equal(rewardsOn({ VERCEL_ENV: "production", STUDIGO_REWARDS: "1", STUDIGO_LEARNER_PROFILE: "1" }), true);
  assert.equal(rewardsOn({ STUDIGO_LEARNER_PROFILE: "0" }), false);
});
