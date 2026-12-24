import { REWARD_ITEMS, countStamps, type RewardItem, type Stamp } from "@studigo/learning";

/** What Studigo owns, what he has on, and what the student has not been shown yet. Safe for the browser. */
export type WardrobeItem = { id: string; name: string; owned: boolean; how: string; have: number; need: number };
export type Wardrobe = { items: WardrobeItem[]; wearing: string | null; toReveal: string[] };

export type LedgerRow = { kind: string; key: string };
export type Appearance = { wearing: Record<string, unknown> | null; revealed: string[] | null } | null;

const HOW: Record<Stamp, { one: string; many: (topics: number) => string }> = {
  own: { one: "Get a topic right on your own.", many: (topics) => `Get ${topics} topics right on your own.` },
  still: { one: "Come back another day and still know a topic.", many: (topics) => `Come back another day and still know ${topics} topics.` },
  somewhere: { one: "Use a topic somewhere new, with Coach.", many: (topics) => `Use ${topics} topics somewhere new, with Coach.` }
};
const WON: Record<Stamp, { one: string; many: (topics: number) => string }> = {
  own: { one: "You got a topic right, all on your own.", many: (topics) => `You got ${topics} topics right on your own.` },
  still: { one: "You came back another day and still knew it.", many: (topics) => `You came back and still knew ${topics} topics.` },
  somewhere: { one: "You took an idea and used it somewhere new.", many: (topics) => `You used ${topics} ideas somewhere new.` }
};
const say = (words: typeof HOW, { needs }: RewardItem) => (needs.topics === 1 ? words[needs.stamp].one : words[needs.stamp].many(needs.topics));

/** What Studigo says when he first gets it, and in the mirror. */
const LINE: Record<string, string> = {
  goggles: "Goggles! Now I look like I know where we're going.",
  reader: "I can see it clearly. You remembered.",
  explorer: "Hat on. What are we exploring next?",
  headphones: "Can't hear you. I'm listening to how smart you are.",
  visor: "Plus, minus, very cool.",
  sash: "Eight topics, still in there. Everyone, make way.",
  beret: "You took an idea somewhere new. That's art."
};

const itemOf = (id: string) => REWARD_ITEMS.find((item) => item.id === id);
export const itemLine = (id: string | null): string => (id && LINE[id]) || "Just me. Still pretty great.";
export const wonLine = (id: string): string => { const item = itemOf(id); return item ? say(WON, item) : ""; };

export function wardrobeFrom(ledger: readonly LedgerRow[], appearance: Appearance): Wardrobe {
  const count = countStamps(ledger.filter((row) => row.kind === "achievement").map((row) => row.key));
  const owned = new Set(ledger.filter((row) => row.kind === "item").map((row) => row.key));
  const revealed = new Set(appearance?.revealed ?? []);
  const items = REWARD_ITEMS.map((item) => ({
    id: item.id, name: item.name, owned: owned.has(item.id), how: say(HOW, item),
    have: Math.min(count[item.needs.stamp], item.needs.topics), need: item.needs.topics
  }));
  // The drawings show one item at a time. The saved shape has room for more.
  const on = Object.values(appearance?.wearing ?? {});
  return {
    items,
    wearing: items.find((item) => item.owned && on.includes(item.id))?.id ?? null,
    toReveal: items.filter((item) => item.owned && !revealed.has(item.id)).map((item) => item.id)
  };
}

/** The saved form of "he has this on". */
export function wearingFor(id: string | null): Record<string, string> {
  const item = id === null ? undefined : itemOf(id);
  return item ? { [item.slot]: item.id } : {};
}

/** Changes when a stamp is won, so the room knows when it is worth asking the server. */
export function stampSignature(topics: readonly { id: string; canonical?: { profile?: { independent: { earned: boolean }; retained: { earned: boolean }; transfer: { earned: boolean } } } | null }[]): string {
  return topics.flatMap(({ id, canonical }) => {
    const profile = canonical?.profile;
    if (!profile) return [];
    const won = [profile.independent, profile.retained, profile.transfer].map((fact) => (fact.earned ? "1" : "0")).join("");
    return won === "000" ? [] : [`${id}:${won}`];
  }).sort().join(",");
}
