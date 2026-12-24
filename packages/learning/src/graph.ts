/**
 * Which topics build on which. An edge A to B means "A helps with B": A comes
 * earlier in the guide and B uses one of A's terms. Pure: the same topics give
 * the same graph, whatever order they arrive in.
 */
export type GraphTopic = { id: string; title: string; objective: string | null; keyTerms: string[]; order: number };
export type TopicGraph = { parents: Record<string, string[]>; children: Record<string, string[]>; depth: Record<string, number> };

const MAX_PARENTS = 3;
/** A term that more than one third of the topics mention says nothing about one topic. Applies from six topics. */
const SHARED_MIN_TOPICS = 6;

const STOP_WORDS = new Set(`a about above after again against all also am an and any are as at be because been
  before being below between both but by can could did do does doing down during each either else even every few
  for from further had has have having he her here hers him his how i if in into is it its itself just me more most
  my no nor not of off on once only or other our out over own same she should so some such than that the their
  them then there these they this those through to too under until up us very was we were what when where which
  while who whom why will with within without would yet you your
  basic basics chapter lesson unit part section topic introduction intro overview review summary module step
  practice question example goal objective find name explain describe learn understand show use using`.split(/\s+/));

/** Simple plural handling: "cells" and "cell", "classes" and "class", "stories" and "story". */
function stem(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(ss|sh|ch|x|z)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

/** Lower case, no accents, content words only: stop words, single letters and bare numbers are dropped. */
function tokens(text: string): string[] {
  return text.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1 && !/^\p{N}+$/u.test(word) && !STOP_WORDS.has(word))
    .map(stem)
    .filter((word) => !STOP_WORDS.has(word));
}

/** Padding makes "cell" match whole words only, so "cellular" never matches "cell". */
const padded = (parts: readonly string[]): string => ` ${parts.join(' ')} `;

type Parent = { id: string; strength: number; order: number };
const byOrder = (a: { id: string; order: number }, b: { id: string; order: number }): number =>
  a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function topicGraph(topics: readonly GraphTopic[]): TopicGraph {
  const sorted = [...topics].sort(byOrder);
  sorted.forEach((topic, i) => {
    if (i > 0 && sorted[i - 1]!.id === topic.id) throw new Error(`Duplicate topic id: ${topic.id}`);
  });

  const segments = new Map<string, string[]>();
  const own = new Map<string, string[]>();
  for (const topic of sorted) {
    const title = tokens(topic.title);
    const phrases = topic.keyTerms.map(tokens).filter((words) => words.length > 0);
    segments.set(topic.id, [title, tokens(topic.objective ?? ''), ...phrases]
      .filter((words) => words.length > 0).map(padded));
    own.set(topic.id, [...new Set([...title, ...phrases.map((words) => words.join(' '))])]);
  }

  const shared = new Set<string>();
  if (sorted.length >= SHARED_MIN_TOPICS) {
    for (const term of new Set([...own.values()].flat())) {
      const needle = padded([term]);
      const mentions = sorted.filter((topic) => segments.get(topic.id)!.some((segment) => segment.includes(needle))).length;
      if (mentions * 3 > sorted.length) shared.add(term);
    }
  }
  const terms = new Map(sorted.map((topic) => [topic.id, own.get(topic.id)!.filter((term) => !shared.has(term))]));

  const candidates = new Map<string, Parent[]>();
  sorted.forEach((later, j) => {
    const found: Parent[] = [];
    for (const earlier of sorted.slice(0, j)) {
      const strength = terms.get(earlier.id)!
        .filter((term) => segments.get(later.id)!.some((segment) => segment.includes(padded([term])))).length;
      if (strength > 0) found.push({ id: earlier.id, strength, order: earlier.order });
    }
    candidates.set(later.id, found);
  });

  // Every candidate parent of a topic, plus everything above them: a longer path already covers those.
  const above = new Map<string, Set<string>>();
  for (const topic of sorted) {
    const set = new Set<string>();
    for (const parent of candidates.get(topic.id)!) {
      set.add(parent.id);
      for (const id of above.get(parent.id)!) set.add(id);
    }
    above.set(topic.id, set);
  }

  const parents: Record<string, string[]> = {};
  const children: Record<string, string[]> = {};
  const depth: Record<string, number> = {};
  for (const topic of sorted) {
    children[topic.id] = [];
    const covered = new Set<string>();
    for (const parent of candidates.get(topic.id)!) for (const id of above.get(parent.id)!) covered.add(id);
    parents[topic.id] = candidates.get(topic.id)!
      .filter((parent) => !covered.has(parent.id))
      .sort((p, q) => q.strength - p.strength || q.order - p.order || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0))
      .slice(0, MAX_PARENTS)
      .map((parent) => parent.id);
  }
  for (const topic of sorted) {
    depth[topic.id] = parents[topic.id]!.reduce((deepest, id) => Math.max(deepest, depth[id]! + 1), 0);
    for (const id of parents[topic.id]!) children[id]!.push(topic.id);
  }
  return { parents, children, depth };
}
