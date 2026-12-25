import type { SupabaseClient } from "@supabase/supabase-js";

/** Topics found in a student's own pages. The teacher's guide decides what a test covers, so these never claim to. */
export const OWN_PAGES = "materials";
/** The same ceiling the student has when they add a topic by hand. */
const MOST_TOPICS = 80;

export type FoundTopic = { title: string; objective: string; keyTerms: string[]; priority: number };
export type KnownTopic = { id: string; title: string; objective: string | null; active: boolean; learner_removed: boolean; origin: string; order_index: number; last_practiced_at: string | null };

const same = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** What the pages add to a class with no guide: topics it does not have, and ones it had before. One the student took out stays out. */
export function placesFrom(found: readonly FoundTopic[], known: readonly KnownTopic[]): { add: Array<FoundTopic & { order: number }>; back: string[] } {
  const add: Array<FoundTopic & { order: number }> = [], back: string[] = [], seen = new Set<string>();
  const last = Math.max(-1, ...known.map((topic) => topic.order_index)), room = MOST_TOPICS - known.filter((topic) => topic.active).length;
  for (const topic of found) {
    const title = same(topic.title), before = known.filter((item) => same(item.title) === title);
    if (!title || seen.has(title) || add.length + back.length >= room) continue;
    seen.add(title);
    if (!before.length) add.push({ ...topic, order: last + 1 + add.length });
    else if (!before.some((item) => item.active || item.learner_removed)) back.push(before[0]!.id);
  }
  return { add, back };
}

/** Two pages read at the same moment can both add a topic. The first one stays; these are the ones of `mine` that came second. */
export function secondCopies(mine: readonly string[], known: readonly KnownTopic[]): string[] {
  return known.filter((topic, index) => mine.includes(topic.id) && known.slice(0, index).some((item) => item.active && same(item.title) === same(topic.title))).map((topic) => topic.id);
}

const practiced = (known: readonly KnownTopic[]) => known.filter((topic) => topic.origin === OWN_PAGES && topic.active && topic.last_practiced_at);

/** A guide that names a topic the student has practiced keeps that topic, instead of starting a new one beside it. */
export function keepPracticed(found: readonly FoundTopic[], known: readonly KnownTopic[]): FoundTopic[] {
  const mine = new Map(practiced(known).map((topic) => [same(topic.title), topic]));
  return found.map((topic) => { const before = mine.get(same(topic.title)); return before ? { ...topic, title: before.title, objective: before.objective ?? "" } : topic; });
}

export async function readKnownTopics(supabase: SupabaseClient, roomId: string): Promise<KnownTopic[]> {
  const { data, error } = await supabase.from("topics").select("id, title, objective, active, learner_removed, origin, order_index, last_practiced_at").eq("room_id", roomId).order("created_at").order("id");
  if (error) throw new Error(`Reading this class's topics failed: ${error.message}`);
  return data as KnownTopic[];
}

/** True while no guide from a teacher says what this class covers. */
export async function hasNoGuide(supabase: SupabaseClient, roomId: string): Promise<boolean> {
  const { data, error } = await supabase.from("documents").select("id").eq("room_id", roomId).in("source_type", ["study_guide", "teacher_material"]).in("status", ["ready", "partial"]).limit(1);
  if (error) throw new Error(`Reading this class's files failed: ${error.message}`);
  return data.length === 0;
}

export async function openPlaces(supabase: SupabaseClient, room: { roomId: string; ownerId: string }, found: readonly FoundTopic[]): Promise<number> {
  const { add, back } = placesFrom(found, await readKnownTopics(supabase, room.roomId));
  let copies: string[] = [];
  if (add.length) {
    const { data, error } = await supabase.from("topics").insert(add.map((topic) => ({
      room_id: room.roomId, owner_id: room.ownerId, title: topic.title, objective: topic.objective || null, key_terms: topic.keyTerms,
      priority: topic.priority, order_index: topic.order, origin: OWN_PAGES, status: "not_started", mastery_score: 0
    }))).select("id");
    if (error) throw new Error(`Adding topics from these pages failed: ${error.message}`);
    copies = secondCopies(data.map((topic) => topic.id as string), await readKnownTopics(supabase, room.roomId));
    if (copies.length) {
      const { error: left } = await supabase.from("topics").delete().in("id", copies).eq("room_id", room.roomId);
      if (left) throw new Error(`Taking out a doubled topic failed: ${left.message}`);
    }
  }
  if (back.length) {
    const { error } = await supabase.from("topics").update({ active: true }).in("id", back).eq("room_id", room.roomId);
    if (error) throw new Error(`Bringing back topics from these pages failed: ${error.message}`);
  }
  return add.length - copies.length;
}

/** A guide replaces the trail. What the student has already practiced stays on it. */
export async function returnPracticed(supabase: SupabaseClient, roomId: string, before: readonly KnownTopic[]): Promise<void> {
  const ids = practiced(before).map((topic) => topic.id);
  if (!ids.length) return;
  const { error } = await supabase.from("topics").update({ active: true }).in("id", ids).eq("room_id", roomId).eq("active", false).eq("learner_removed", false);
  if (error) throw new Error(`Keeping practiced topics failed: ${error.message}`);
}
