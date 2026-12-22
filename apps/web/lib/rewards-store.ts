import type { SupabaseClient } from "@supabase/supabase-js";
import { achievementsFor, itemsFor, learnerProfile } from "@studigo/learning";
import { loadLearnerHistory, loadLessonTimes } from "./learner-profile";
import { programFlag } from "./program-flags";
import { wardrobeFrom, wearingFor, type Appearance, type LedgerRow, type Wardrobe } from "./wardrobe";

// ---------------------------------------------------------------------------
// The only code that writes the reward ledger for lessons. It works out what a
// student has earned from saved evidence. Nothing a browser sends is a claim.
// The contract is docs/program/LEDGER_CONTRACT.md.
// ---------------------------------------------------------------------------

/** Items are won with stamps, so the closet needs the profile that shows them. */
export const rewardsOn = (env?: Record<string, string | undefined>): boolean =>
  programFlag("STUDIGO_REWARDS", env) && programFlag("STUDIGO_LEARNER_PROFILE", env);

const PAGE = 1000;
async function readLedger(client: SupabaseClient, userId: string): Promise<LedgerRow[]> {
  const rows: LedgerRow[] = [];
  for (;;) {
    const { data, error } = await client.from("reward_ledger").select("kind, key").eq("owner_id", userId).order("kind").order("key").range(rows.length, rows.length + PAGE - 1);
    if (error || !data) throw new Error("Could not open the closet.");
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

async function readAppearance(client: SupabaseClient, userId: string): Promise<Appearance> {
  const { data, error } = await client.from("companion_appearance").select("wearing, revealed").eq("owner_id", userId).maybeSingle();
  if (error) throw new Error("Could not open the closet.");
  return data;
}

export async function loadWardrobe(client: SupabaseClient, userId: string): Promise<Wardrobe> {
  const [ledger, appearance] = await Promise.all([readLedger(client, userId), readAppearance(client, userId)]);
  return wardrobeFrom(ledger, appearance);
}

type Entry = { kind: "achievement" | "item"; key: string; evidence: Record<string, unknown>; earned_at: string };
/** Adds what is missing. Two requests at once, or the same one twice, leave one row each. */
async function add(service: SupabaseClient, userId: string, entries: Entry[]): Promise<void> {
  if (!entries.length) return;
  const { error } = await service.from("reward_ledger")
    .upsert(entries.map((entry) => ({ ...entry, owner_id: userId, source: "learn" })), { onConflict: "owner_id,kind,key", ignoreDuplicates: true });
  if (error) throw new Error("Could not save what you won.");
}

/** Reads one room's evidence and writes down anything it has newly proved. Safe to call at any time. */
export async function settleRoom({ supabase, service, userId, roomId, now = new Date() }: {
  supabase: SupabaseClient; service: SupabaseClient; userId: string; roomId: string; now?: Date;
}): Promise<Wardrobe> {
  const [topics, history, lessons, ledger] = await Promise.all([
    supabase.from("topics").select("id").eq("room_id", roomId).eq("active", true).limit(PAGE),
    loadLearnerHistory({ supabase, userId, roomId }),
    loadLessonTimes(service, userId, roomId),
    readLedger(service, userId)
  ]);
  if (topics.error || !topics.data) throw new Error("Could not read this room's topics.");
  const has = new Set(ledger.map((row) => `${row.kind}:${row.key}`));
  const won = achievementsFor(topics.data.map(({ id }) => [id, learnerProfile({ userId, roomId, topicId: id }, history.get(id) ?? [], lessons.get(id))] as const))
    .filter((one) => !has.has(`achievement:${one.key}`));
  await add(service, userId, won.map((one) => ({ kind: "achievement", key: one.key, evidence: { roomId, topicId: one.topicId }, earned_at: one.earnedAt })));

  const achievements = [...ledger.filter((row) => row.kind === "achievement").map((row) => row.key), ...won.map((one) => one.key)];
  const items = itemsFor(achievements).filter((item) => !has.has(`item:${item.id}`));
  await add(service, userId, items.map((item) => ({ kind: "item", key: item.id, evidence: { ...item.needs }, earned_at: now.toISOString() })));
  return loadWardrobe(service, userId);
}

export class NotEarnedError extends Error {}

/** Changes what he has on. Null takes it off. */
export async function wear(service: SupabaseClient, userId: string, id: string | null): Promise<Wardrobe> {
  const wardrobe = await loadWardrobe(service, userId);
  if (id !== null && !wardrobe.items.some((item) => item.id === id && item.owned)) throw new NotEarnedError("That one isn't yours yet.");
  const { error } = await service.from("companion_appearance").upsert({ owner_id: userId, wearing: wearingFor(id) }, { onConflict: "owner_id" });
  if (error) throw new Error("Could not change what he has on.");
  return { ...wardrobe, wearing: id };
}

/** Remembers that the student has seen these, so no win is announced twice or missed. */
export async function markRevealed(service: SupabaseClient, userId: string, ids: readonly string[]): Promise<Wardrobe> {
  const [{ items }, appearance] = await Promise.all([loadWardrobe(service, userId), readAppearance(service, userId)]);
  const won = items.filter((item) => item.owned && ids.includes(item.id)).map((item) => item.id);
  const revealed = [...new Set([...(appearance?.revealed ?? []), ...won])];
  const { error } = await service.from("companion_appearance").upsert({ owner_id: userId, revealed }, { onConflict: "owner_id" });
  if (error) throw new Error("Could not save that.");
  return loadWardrobe(service, userId);
}
