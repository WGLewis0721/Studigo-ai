/** Formative "which line states this?" check. Both options come from the source. */
const LABEL = /^(who|where|what|when|why|job)\??$/i;

export function sourceSentences(excerpt: string): string[] {
  const lines = excerpt
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const merged: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (LABEL.test(line) && lines[index + 1]) {
      const prompt = line.endsWith("?") ? line : `${line}?`;
      merged.push(`${prompt} ${lines[index + 1]}`);
      index += 1;
      continue;
    }
    merged.push(line);
  }
  return merged.filter((line) => line.length > 12);
}

export type ExplainDelivery = "simpler" | "standard" | "deeper";

export type MissionBeat =
  | { kind: "read"; title: string; body: string }
  | { kind: "choice"; prompt: string; options: string[]; answer: number }
  | { kind: "blank"; prompt: string; before: string; after: string; answer: string; options: string[] }
  | { kind: "boxes"; prompt: string; options: string[]; answers: number[] };

const STOP = new Set(["that", "this", "with", "from", "your", "have", "been", "they", "their", "them", "what", "when", "where", "which", "about", "into", "than", "then", "some", "other", "does", "make", "made", "same", "such", "both", "each", "every", "whole", "very", "many", "much", "inside", "outside", "around", "before", "after", "between", "through", "under", "over", "onto"]);

function contentWords(text: string): string[] {
  return text.split(/[^A-Za-z0-9]+/).filter((word) => word.length > 3 && !STOP.has(word.toLowerCase()));
}

function uniqueWords(words: string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const word of words) {
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(word);
  }
  return kept;
}

const POINTS_BACK = /^(?:this|that|these|those|it|its|they|their|he|she|his|her|such|both|also|then|however|there|here)\b/i;

/** Each check gets its own source fact. A longer reading earns more checks, up to ten. */
function factOrder(sentences: string[], target: number): number[] {
  // "Those words mean..." makes no sense as a question on its own, so it is only read, not asked about.
  const askable = sentences.map((_, index) => index).filter((index) => !POINTS_BACK.test(sentences[index]));
  const pool = askable.length >= 2 ? askable : sentences.map((_, index) => index);
  const first = pool.includes(target) ? target : pool[0];
  const rest = pool.filter((index) => index !== first);
  // Spread the first three checks across the passage before filling the gaps.
  const middle = rest[Math.floor((rest.length - 1) / 3)];
  const last = rest[Math.floor((rest.length - 1) * 2 / 3)];
  return [first, middle, last, ...rest].filter((index, position, order) =>
    index !== undefined && order.indexOf(index) === position);
}

const listed = (text: string) => new Set(text.split(" "));
const BE = listed("is are was were");
const HELPERS = listed("has have had must may might should cannot");
const PAST = listed("became began broke brought built came changed chose created decided discovered did elected ended explored fought found formed gave grew had held helped invented joined kept led left lost made moved passed ran sent settled signed started taught took turned used voted went won worked wrote");
const PRESENT = listed("allow become begin belong break bring build carry cause change choose come connect contain control cover create decide depend describe eat elect end explain form get give grow happen help hold include interpret keep lead let list live make mean measure move need protect pass produce provide pull push react register represent respond rule run send serve show start stay take teach tell travel turn use vote work write");
const OPENERS = listed("the a an some other many most each every all any no our your their its his her my one two three few several of in on at to for by with from and or who that which not");

/** Who or what a sentence is about, and the verb that follows. Null when it is not that plain. */
function plainSubject(sentence: string): { name: string; verb: string; when: "be" | "can" | "helper" | "past" | "one" | "many" } | null {
  const tokens = sentence.split(/\s+/);
  for (let index = 1; index < Math.min(tokens.length - 1, 12); index += 1) {
    const verb = tokens[index].toLowerCase();
    if (OPENERS.has(tokens[index - 1].toLowerCase())) continue;
    const base = verb.endsWith("ies") ? verb.slice(0, -3) + "y" : verb.replace(/(?<=ch|sh|ss)es$|s$/, "");
    const when = BE.has(verb) ? "be" : verb === "can" || verb === "will" ? "can" : HELPERS.has(verb) ? "helper"
      : PAST.has(verb) ? "past" : PRESENT.has(verb) ? "many" : PRESENT.has(base) ? "one" : null;
    if (!when) { if (/[,;:.!?]$/.test(verb)) return null; continue; }
    const name = tokens.slice(0, index).join(" ").replace(/,$/, "");
    return name.length <= 65 && !/[,;:]/.test(name) ? { name, verb, when } : null;
  }
  return null;
}

/** A gap here teaches nothing, and as a wrong answer it gives itself away. */
const FILL = listed("always never often sometimes usually until enough together called through while still very much more back down away along around high");
function carriesMeaning(word: string): boolean {
  const lower = word.toLowerCase(), base = lower.endsWith("ies") ? lower.slice(0, -3) + "y" : lower.replace(/(?<=ch|sh|ss)es$|s$/, "");
  const root = lower.replace(/(?:ing|ed)$/, "");
  return ![lower, base, root, `${root}e`].some((form) => FILL.has(form) || PAST.has(form) || PRESENT.has(form));
}

const definedTerm = (sentence: string) => sentence.match(/^([A-Za-z][A-Za-z\s-]{2,55})\s*[—–:]\s+.{12,}$/)?.[1]?.trim();
const condition = (sentence: string) => sentence.match(/^(?:When|If)\s+([^,]{5,70}),/i)?.[1]?.trim();

/** What a sentence is about, without a leading "the", for telling two facts about the same thing apart. */
function about(sentence: string): string | null {
  return (definedTerm(sentence) ?? condition(sentence) ?? plainSubject(sentence)?.name ?? null)
    ?.toLowerCase().replace(/^(?:the|a|an|some|other|many|most|each|every)\s+/, "") ?? null;
}

/** A sentence starts with a capital; a name keeps it. The rest of the passage shows which one this is. */
function insideSentence(name: string, plural: boolean, passage: string[]): string {
  const first = name.split(" ")[0];
  const lower = first.toLowerCase();
  const plain = OPENERS.has(lower) || passage.some((line) => line.split(/[^A-Za-z']+/).includes(lower))
    || (plural && !/(?:ans|ese|ish)$/.test(lower) && !/^[A-Z]/.test(name.split(" ")[1] ?? ""));
  return plain ? lower + name.slice(first.length) : name;
}

/** Words that sort a page, not words to learn. "What does Example mean?" asks nothing. */
const AIM = /^(?:goal|objective|aim)$/i;
const NOT_A_TERM = /^(?:examples?|notes?|tips?|remember|reminder|hint|key ideas?|important|warning|question|answer|directions|instructions)$/i;

/** A question whose answer is this one sentence, or null when none can be asked in plain words. */
function questionFor(sentence: string, passage: string[]): string | null {
  const term = definedTerm(sentence);
  if (term && AIM.test(term)) return "What is the goal according to your guide?";
  if (term && NOT_A_TERM.test(term)) return null;
  if (term) return `What does "${term}" mean according to your guide?`;
  const when = condition(sentence);
  if (when) return `What happens when ${when} according to your guide?`;
  const subject = plainSubject(sentence);
  if (!subject) return null;
  const name = insideSentence(subject.name, subject.when === "many" || subject.verb === "are" || subject.verb === "were", passage);
  switch (subject.when) {
    case "be": return `How does your guide describe ${name}?`;
    case "can": return `What ${subject.verb} ${name} do according to your guide?`;
    case "past": return `What does your guide say ${name} did?`;
    case "one": return `What does your guide say ${name} does?`;
    case "many": return `What does your guide say ${name} do?`;
    default: return `What does your guide say about ${name}?`;
  }
}

/** Wrong answers for a question. Another true fact about the same thing would be a second right answer. */
function otherFacts(sentences: string[], index: number, level: ExplainDelivery): string[] {
  const key = about(sentences[index]);
  const other = sentences.filter((sentence, position) => position !== index && sentence !== sentences[index]);
  if (!key) return other.slice(0, level === "simpler" ? 2 : 3);
  const apart = other.filter((sentence) => !sentence.toLowerCase().includes(key));
  const mentions = other.filter((sentence) => sentence.toLowerCase().includes(key) && !(about(sentence) ?? key).includes(key));
  return [...apart, ...mentions.slice(0, Math.max(0, 2 - apart.length))].slice(0, level === "simpler" ? 2 : 3);
}

function choiceBeat(sentences: string[], index: number, level: ExplainDelivery, boxes = false): MissionBeat {
  const answer = sentences[index];
  const prompt = questionFor(answer, sentences);
  const options = otherFacts(sentences, index, level);
  if (!prompt || !options.length) {
    const blank = blankBeat(sentences, index, level);
    if (blank) return blank;
  }
  const slot = index % (options.length + 1);
  options.splice(slot, 0, answer);
  const ask = prompt ?? "Which line did you read in your guide?";
  return boxes
    ? { kind: "boxes", prompt: ask, options, answers: [slot] }
    : { kind: "choice", prompt: ask, options, answer: slot };
}

/** The sentence without a label that only sorts the page. "Goal" is no wrong answer to anything. */
function withoutLabel(sentence: string): string {
  const term = definedTerm(sentence);
  return term && (AIM.test(term) || NOT_A_TERM.test(term)) ? sentence.replace(/^[^—–:]*[—–:]\s+/, "") : sentence;
}

const NAMES_NEXT = /\b(?:the|an?|one|both|each|every|same|its|their|our|your|his|her|of|in|on|into|onto|from|through|with|by|for|at|between|around|over|under)\s+(?=([A-Za-z0-9]+))/gi;

/** How well a wrong word fits the gap: the same form, and the same place in a sentence. Otherwise the grammar gives the answer away. */
function fits(hole: string, passage: string[]): (word: string) => number {
  const named = new Set(passage.flatMap((line) => [...line.matchAll(NAMES_NEXT)].map((match) => match[1]!.toLowerCase())));
  const many = (word: string) => /[^s]s$/.test(word), capital = (word: string) => /^[A-Z]/.test(word);
  return (word) => Number(many(word) === many(hole) && capital(word) === capital(hole)) + Number(named.has(word.toLowerCase()) === named.has(hole.toLowerCase()));
}

function blankBeat(sentences: string[], index: number, level: ExplainDelivery): MissionBeat | null {
  const answer = sentences[index];
  const subject = about(answer) ?? "";
  const candidateWords = contentWords(answer).filter((word) => !subject.includes(word.toLowerCase()));
  const telling = candidateWords.filter(carriesMeaning);
  const words = telling.length ? telling : candidateWords.length ? candidateWords : contentWords(answer);
  const hole = (level === "deeper"
    ? [...words].sort((a, b) => b.length - a.length)[0]
    : level === "simpler" ? [...words].sort((a, b) => a.length - b.length)[0]
      : words[Math.floor(words.length / 2)]) ?? "";
  const at = hole ? answer.search(new RegExp(`\\b${hole}\\b`)) : -1;
  const inAnswer = new Set(contentWords(answer).map((word) => word.toLowerCase()));
  const others = uniqueWords(sentences.filter((_, position) => position !== index).flatMap((sentence) => contentWords(withoutLabel(sentence))))
    .filter((word) => word.toLowerCase() !== hole.toLowerCase());
  const fresh = others.filter((word) => !inAnswer.has(word.toLowerCase()));
  const meant = fresh.filter(carriesMeaning);
  const fit = fits(hole, sentences);
  const extras = [...meant.sort((a, b) => fit(b) - fit(a)), ...fresh.filter((word) => !carriesMeaning(word)), ...others.filter((word) => inAnswer.has(word.toLowerCase()))]
    .slice(0, level === "simpler" ? 1 : 2);
  if (at < 0 || !extras.length) return null;
  const options = [...extras];
  const wordSlot = index % (options.length + 1);
  options.splice(wordSlot, 0, hole);
  return {
    kind: "blank", prompt: "Which word is missing?",
    before: answer.slice(0, at), after: answer.slice(at + hole.length),
    answer: hole, options
  };
}

/** The persisted mission has four phases. Sparse sources end with a reading handoff rather than replaying a fact. */
export function missionBeats(_objective: string, sentences: string[], target: number, level: ExplainDelivery = "standard"): MissionBeat[] {
  const order = factOrder(sentences, target);
  const lead = level === "simpler" ? "Watch." : level === "deeper" ? "Notice this." : "Here it is.";
  const beats: MissionBeat[] = [{ kind: "read", title: lead, body: sentences[order[0]] ?? "" }];
  if (order.length < 2) return beats;
  beats.push(choiceBeat(sentences, order[0], level));
  beats.push(blankBeat(sentences, order[1], level) ?? choiceBeat(sentences, order[1], level));
  beats.push(order.length >= 3 ? choiceBeat(sentences, order[2], level, true)
    : { kind: "read", title: "You have covered the distinct ideas in this passage.", body: "Continue when you're ready to practice independently." });
  return beats;
}

/** Add one new fact per check; no fact is reused by another question. */
export function supplementalMissionBeats(_objective: string, sentences: string[], target: number, level: ExplainDelivery = "standard"): MissionBeat[] {
  const order = factOrder(sentences, target);
  const wordCount = sentences.join(" ").trim().split(/\s+/).length;
  const baseQuestions = Math.min(3, order.length);
  const desiredQuestions = Math.min(10, Math.max(baseQuestions, Math.ceil(wordCount / 30)));
  return order.slice(3, 3 + Math.max(0, desiredQuestions - baseQuestions))
    .map((index, position) => position % 2 === 0
      ? choiceBeat(sentences, index, level) : blankBeat(sentences, index, level) ?? choiceBeat(sentences, index, level));
}

/** "The Three Branches of Government" names a page. It does not say anything about it. */
const SECTION = /^(?:study guide|topic|chapter|unit|lesson|section|part|module|week|review)\b[^:.!?]{0,14}:\s*\S/i;
export function isHeading(line: string): boolean {
  if (SECTION.test(line) && !/[.!?]$/.test(line)) return true;
  return !/[.!?]$/.test(line) && !/[?—–:]/.test(line)
    && line.split(/\s+/).every((word) => word.length < 4 || /^(?:from|with|into|over)$/.test(word) || !/^[a-z]/.test(word));
}

function words(value: string): string[] {
  return value.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3);
}

export function tapCheck(objective: string, excerpt: string): { sentences: string[]; target: number } | null {
  const sentences = sourceSentences(excerpt);
  if (sentences.length < 2) return null;
  const wanted = words(objective);
  // Prefer meaningful explanatory passages over long OCR headers or contents
  // lines. If the objective is a generic chapter title, choose a real factual
  // sentence, not the matching title itself.
  const eligible = sentences.map((sentence, index) => ({ sentence, index }))
    .filter(({ sentence }) => sentence.length >= 27 &&
      sentence.split(/\s+/).length >= 5 &&
      !isHeading(sentence) &&
      !/^(page\s*\d+|government\s*\/|study materials)/i.test(sentence));
  if (eligible.length < 2) return null;
  const candidates = eligible.filter(({ sentence }, position) => {
    const tokens = new Set(words(sentence));
    return !eligible.slice(0, position).some(({ sentence: previous }) => {
      const prior = new Set(words(previous));
      const overlap = [...tokens].filter((word) => prior.has(word)).length;
      const sameNumbers = JSON.stringify(sentence.match(/\d+/g) ?? []) === JSON.stringify(previous.match(/\d+/g) ?? []);
      return sentence.toLowerCase() === previous.toLowerCase() ||
        (sameNumbers && tokens.size >= 8 && prior.size >= 8 && overlap / Math.max(tokens.size, prior.size) >= 0.95);
    });
  }).map(({ sentence, index }) => ({ sentence, index }));
  if (candidates.length < 2) return null;
  let target = 0;
  let best = -1;
  candidates.forEach(({ sentence, index }) => {
    const seen = words(sentence);
    const score = wanted.filter((word) => seen.some((token) => token === word || token.startsWith(word))).length;
    const isDefinition = /[—–:]\s+[a-z]/i.test(sentence);
    const isStatement = /[.!?]$/.test(sentence);
    const quality = score * 10 + (isDefinition ? 3 : 0) + (isStatement ? 1 : 0);
    if (quality > best) {
      best = quality;
      target = index;
    }
  });
  // Never send extracted headings into the distractor or evidence pools.
  // Cursor and quiz generation must both use the same filtered source subset.
  return { sentences: candidates.map((candidate) => candidate.sentence),
    target: candidates.findIndex((candidate) => candidate.index === target) };
}
