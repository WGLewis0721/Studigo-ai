import type { FindId } from "@studigo/learning";

/** `why` stands beside it on the results, `says` is for when it is looked at again, and `clue` is for before it is found. */
export type FindInfo = { name: string; why: string; says: string; clue: string };

/** The rules behind these words are in packages/learning/src/finds.ts. */
export const FINDS: Record<FindId, FindInfo> = {
  boomerang: { name: "Boomerang", why: "You beat one that got you", says: "A question got you once. It came back, and you beat it.", clue: "Throw it and it comes back. So do questions you miss." },
  fossil: { name: "Fossil", why: "You knew it a week later", says: "You left a topic alone for a week. It was still in there!", clue: "Really old. What do you still know after a whole week?" },
  jar: { name: "Mended jar", why: "Sure, wrong, then fixed", says: "You were sure, and you were wrong. Then you fixed it. Now it's gold.", clue: "This one broke. Then somebody fixed their mistake." },
  prism: { name: "Prism", why: "You knew it on three days", says: "One topic, and you knew it on three different days.", clue: "One topic. Know it on three different days." },
  map: { name: "Treasure map", why: "Every gem on one island", says: "Every gem on one island. You walked the whole thing.", clue: "Pick an island. Win every gem on it." },
  compass: { name: "Compass", why: "You guessed it, then knew it", says: "First time, you guessed. Next time, you knew.", clue: "For when you're lost. Tell me when you guess, then go and learn it." },
  stones: { name: "Stone stack", why: "Three topics in a row", says: "Three topics, right in a row, with no help. Don't bump it!", clue: "Three different topics. Get one right in each, in a row." },
  firefly: { name: "Firefly lantern", why: "You got it back", says: "One got away from you. You went back and caught it.", clue: "Something got away. Go back and catch it." }
};

const COUNT = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven"] as const;

/** What he says in front of the wall. `fresh` is how many they have not seen here yet. */
export function wallLine(found: number, fresh: number): string {
  if (fresh > 0) return fresh === 1 ? "Look! Something turned up." : "Look! More than one thing turned up.";
  if (found === 0) return "Things turn up here on their own. Tap a dark one for a clue.";
  if (found >= Object.keys(FINDS).length) return "Every single one. Best wall in the sky.";
  return `${COUNT[found]} so far. The dark ones have clues.`;
}
