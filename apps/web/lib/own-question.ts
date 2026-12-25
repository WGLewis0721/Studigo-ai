/** What the app's own buttons send, and the ways a student asks to be quizzed. Those open a question, as always. */
const WANTS_PRACTICE = /^\s*(?:please\s+)?coach\b|\b(?:quiz|test|coach|challenge|drill|ask|check)\s+(?:me|us)\b|\bpracti[cs]e\b|\b(?:another|next|new|harder|easier)\s+(?:one|question|topic)\b|(?:^|[.!?,]\s*)(?:can|could|shall|should|may|will|would)\s+(?:we|you|i)\s+(?:please\s+)?(?:do|start|try|begin|go|move|skip|work|play|study|learn)\b|\bwhat\s+(?:should|do|can|are)\s+(?:i|we)\s+(?:\w+\s+)?(?:do|doing|study|studying|learn|learning|work|next|now)\b/i;
/** Small talk about Studigo. There is no page to answer it from. */
const SMALL_TALK = /\b(?:how|who|what|where|why)\s+(?:are|r)\s+(?:you|u)\b(?!\s+(?:supposed|meant|able|allowed))|\byour\s+(?:name|favou?rite)\b|\bwhat'?s\s+(?:up|next|new)\b/i;
const ASKS = /(?:^|[.!?,]\s*|\b(?:but|and|so|ok|okay|wait|hey|um)\s+)(?:why|how|what|whats|what's|when|where|who|whose|which|explain|tell\s+me\s+(?:about|why|how|what)|(?:i\s+)?(?:don'?t|do\s+not|didn'?t|dont|didnt)\s+(?:get|understand|know)\s+(?:why|how|what|when|where))\b/i;

/** True when the student is asking something of their own, not asking for a question. */
export function isOwnQuestion(text: string): boolean {
  const said = text.trim().replace(/[’‘]/g, "'");
  if (said.split(/\s+/).length < 3 || WANTS_PRACTICE.test(said) || SMALL_TALK.test(said)) return false;
  return ASKS.test(said) || /\?\s*$/.test(said);
}

export const OWN_ANSWER_STYLE = [
  "The learner is a child who asked this in their own words. Answer in two or three short sentences they could say back.",
  "Use everyday words. When you use a course word, say what it means.",
  "Do not use headings or bullets. Never remark on what the learner did not know. Stop when the question is answered: no task, no question, no \"now you try\" and no \"try saying\", even if a teaching style above asks for one.",
  "Say only what the excerpts say. If the thing they ask about is there, answer straight away with what the excerpts tell about it, even when that is only part of the reason.",
  "Only when the thing itself is missing, such as asking why someone left when no excerpt says that anyone left, treat it as a mix-up: begin with \"Your pages don't say that\", then what they do say. Never explain why something happened when no excerpt says it happened."
].join(" ");

/** The buttons under a reply, when the reply was an answer to the student's own question. */
const AGAIN: Record<string, string> = {
  simplify: "They asked for it simpler. Say it again with shorter words, one small step at a time.",
  help_request: "They are still stuck. Say it again another way, with shorter words, one small step at a time.",
  example: "They asked for an example. Give one the excerpts support, and cite it."
};

/** The student's question this turn is about, and how to answer it. Null when the turn is not about one. */
export function ownQuestion(said: string, intentOf: (text: string) => string, earlier: readonly string[]): { question: string; again: string | null } | null {
  if (isOwnQuestion(said)) return { question: said, again: null };
  const again = AGAIN[intentOf(said)];
  if (!again) return null;
  const before = [...earlier].reverse().find((text) => text.trim() !== said.trim() && !AGAIN[intentOf(text)]);
  return before && isOwnQuestion(before) ? { question: before, again } : null;
}

export const NOT_IN_THE_PAGES = "I can't find that one in your pages, so I won't guess. If you have a page about it, add it and ask me again.";
