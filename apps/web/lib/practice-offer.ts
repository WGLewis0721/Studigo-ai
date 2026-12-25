/** What Coach ends a reply with when there is something to say yes to. The game shows it as a key instead of a sentence. */
export const ANOTHER_ONE = "Want another one on this?";
export const tryOne = (topic?: string) => topic ? `Want to try one on ${topic}?` : "Want to try one from your pages?";

const OFFER = /\s*Want (another one on this|to try one (?:on [^\n]+|from your pages))\?$/;

/** A reply without its offer, and what the key that says yes should read. */
export function splitOffer(reply: string): { words: string; offer: string | null } {
  const said = reply.trim(), match = said.match(OFFER);
  return match ? { words: said.slice(0, match.index).trim(), offer: match[1]!.startsWith("another") ? "Another one" : "Yes, try one" } : { words: said, offer: null };
}
