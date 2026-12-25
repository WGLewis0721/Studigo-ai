// What a finished round proved, worked out from saved answers: what was won, what comes
// next, and when each part of the results appears. No React and no clock in here.

import type { FindId } from "@studigo/learning";
import { newest, partWords, type ClosetCounts, type Opened } from "./closet";
import { FINDS } from "./finds";
import { gemOf } from "./gems";
import type { Topic } from "./rooms";
import type { Item } from "./skins";

/** What the saved answers say about one topic. `alone` only ever grows. */
export type TopicProof = { id: string; title: string; gem: Item; alone: number; has: boolean; lost: boolean };
/** A whole class at one moment. `at` tells a fresh one from the one before the round. */
export type Proof = { at: number; topics: TopicProof[]; /** What has turned up on the wall, over every class. */ finds?: FindId[]; /** What opens the closet, over every class. */ closet?: ClosetCounts };

export function proofOf(topics: Topic[], at: number, { finds, closet }: Pick<Proof, "finds" | "closet"> = {}): Proof | null {
  if (!topics.some((topic) => topic.canonical?.profile)) return null;
  return {
    at, ...(finds ? { finds } : {}), ...(closet ? { closet } : {}),
    topics: [...topics].sort((a, b) => a.order_index - b.order_index || a.id.localeCompare(b.id)).map(({ id, title, canonical }) => {
      const profile = canonical?.profile;
      return { id, title, gem: gemOf(id, profile), alone: profile?.independent.times ?? 0, has: Boolean(profile?.independent.earned), lost: Boolean(profile?.needsCheck) };
    })
  };
}

export type NextPrize = { item: Item; name: string; how: string; half: boolean };
export type Prize =
  /** Questions that got them another day, and did not get them today. */
  | { kind: "beaten"; count: number }
  /** A topic that had slipped, and is theirs again. */
  | { kind: "back"; title: string }
  /** A gem they had, in a richer material. */
  | { kind: "richer"; item: Item; title: string }
  | { kind: "gem"; item: Item; title: string }
  /** Something that turned up on its own. It is never promised beforehand. */
  | { kind: "find"; id: FindId }
  /** Something new to put on him. */
  | { kind: "closet"; part: Opened };
/** One block of the results. */
export type Block =
  /** Everything they have got right by themselves in this class, before and after. */
  | { kind: "alone"; from: number; to: number }
  | Prize
  | ({ kind: "next" } & NextPrize);

/** Two by two. */
const MOST = 4;

/**
 * What goes under the score, at most four. Only what the server saved counts, so without its answer there is
 * nothing but the rematches. New gems and finds always have a place; the count and what comes next give theirs up first.
 */
export function wonBy(before: Proof | null, after: Proof | null, topicIds: readonly string[], beaten: number): Block[] {
  const rematches: Prize[] = beaten > 0 ? [{ kind: "beaten", count: beaten }] : [];
  if (!before || !after) return rematches;
  const pairs = after.topics.flatMap((now) => { const was = before.topics.find((topic) => topic.id === now.id); return was ? [{ was, now }] : []; });
  const finds = before.finds && after.finds ? after.finds.filter((id) => !before.finds!.includes(id)) : [];
  const opened = before.closet && after.closet ? newest(before.closet, after.closet) : null;
  const back = pairs.filter(({ was, now }) => was.has && was.lost && !now.lost).map(({ now }): Prize => ({ kind: "back", title: now.title }));
  const all: Prize[] = [
    // the find already says it, when it is about the same one thing
    ...(beaten === 1 && finds.includes("boomerang") ? [] : rematches),
    ...(back.length === 1 && finds.includes("firefly") ? [] : back),
    ...pairs.filter(({ was, now }) => was.has && now.has && was.gem.finish !== now.gem.finish).map(({ now }): Prize => ({ kind: "richer", item: now.gem, title: now.title })),
    ...pairs.filter(({ was, now }) => !was.has && now.has).map(({ now }): Prize => ({ kind: "gem", item: now.gem, title: now.title })),
    ...finds.map((id): Prize => ({ kind: "find", id })),
    ...(opened ? [{ kind: "closet", part: opened } as const] : [])
  ];
  const blocks: Block[] = all.slice(-MOST);
  const next = nextPrize(after, topicIds);
  if (next && blocks.length < MOST) blocks.push({ kind: "next", ...next });
  const sum = (key: "was" | "now") => pairs.reduce((total, pair) => total + pair[key].alone, 0), from = sum("was"), to = sum("now");
  if (to > 0 && to >= from && blocks.length < MOST) blocks.unshift({ kind: "alone", from, to });
  return blocks;
}

/** The one thing worth another go: this topic's gem, then making it glow, then the next gem on the trail. */
export function nextPrize({ topics }: Proof, topicIds: readonly string[]): NextPrize | null {
  const here = topics.filter((topic) => topicIds.includes(topic.id));
  const open = here.filter((topic) => !topic.has).sort((a, b) => b.alone - a.alone)[0];
  // Picking the right option can be luck, so it takes two of those. One so far is half a gem.
  if (open) return { item: open.gem, half: open.alone > 0, name: open.alone > 0 ? "Half a gem" : "Next gem", how: open.alone > 0 ? "One more by yourself" : "Win it by yourself" };
  const plain = here.find((topic) => topic.gem.finish === "gem");
  if (plain) return { item: { ...plain.gem, finish: "glow" }, half: false, name: "Make it glow", how: "On another day" };
  const ahead = topics.find((topic) => !topic.has);
  return ahead ? { item: ahead.gem, half: false, name: "Next gem", how: ahead.title } : null;
}

/** What stands beside a block's picture. */
export function blockWords(block: Block): { name: string; note: string } {
  switch (block.kind) {
    case "alone": return { name: "Right by yourself", note: "So far in this class" };
    case "beaten": return { name: "Rematch won", note: block.count === 1 ? "It got you before" : `${block.count} that got you before` };
    case "back": return { name: "Got it back", note: block.title };
    case "richer": return { name: block.item.finish === "prism" ? "It shines now" : "It glows now", note: block.title };
    case "closet": return partWords(block.part);
    case "find": return { name: FINDS[block.id].name, note: FINDS[block.id].why };
    case "gem": return { name: "New gem", note: block.title };
    case "next": return { name: block.name, note: block.how };
  }
}

export type Beat = { name: "plate" | "cloth" | "count" | "score" | "block" | "keys"; index: number; at: number };

/** The round itself: the plate lands, the banner drops, and the right answers are counted up. Times are in milliseconds. */
export function roundBeats(right: number): Beat[] {
  const each = Math.min(190, 1100 / Math.max(1, right)), first = 980;
  return [
    { name: "plate", index: 0, at: 220 }, { name: "cloth", index: 0, at: 520 },
    ...Array.from({ length: right }, (_, index): Beat => ({ name: "count", index, at: Math.round(first + index * each) })),
    { name: "score", index: 0, at: Math.round(first + right * each + 90) }
  ];
}

const big = (block: Block) => block.kind === "gem" || block.kind === "find";

/** Then the blocks, one at a time. A new gem or a find keeps them waiting a moment longer than anything else. */
export function blockBeats(blocks: readonly Block[]): Beat[] {
  const beats: Beat[] = [];
  let at = 420;
  blocks.forEach((block, index) => {
    if (big(block)) at += 380;
    beats.push({ name: "block", index, at });
    at += big(block) ? 640 : block.kind === "alone" && block.to > block.from ? 800 : 340;
  });
  return [...beats, { name: "keys", index: 0, at }];
}
