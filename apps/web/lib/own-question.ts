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
  "The learner is a child who asked this in their own words. Answer it directly in two or three short sentences they could say back.",
  "Use everyday words. When you use a course word, say what it means.",
  "Do not use headings or bullets. Do not ask a question at the end. Never remark on what the learner did not know."
].join(" ");

export const NOT_IN_THE_PAGES = "I can't find that one in your pages, so I won't guess. If you have a page about it, add it and ask me again.";
