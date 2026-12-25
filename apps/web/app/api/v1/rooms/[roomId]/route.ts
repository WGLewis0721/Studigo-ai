import { requireApiUser } from "@/lib/auth";
import { askAbout, classMap, loadClass } from "@/lib/class-store";
import { closetOn } from "@/lib/closet-store";
import { aboutMe, memoryOn, recallRoom } from "@/lib/companion-memory";
import { loadCounts, loadFinds } from "@/lib/finds-store";
import { playFirst } from "@/lib/program-flags";
import { proofOf } from "@/lib/results";
import { drainStorageCleanup } from "@/lib/storage-cleanup";
import { parseTestDate } from "@/lib/validation";

export const runtime = "nodejs";

/** One class for the phone app: the trail, its files, and what the saved answers prove so far. */
export async function GET(_request: Request, { params }: { params: Promise<{ roomId: string }> }) {
  const { user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  const { roomId } = await params;
  if (!playFirst() || !/^[0-9a-f-]{36}$/i.test(roomId)) return Response.json({ error: "Not found" }, { status: 404 });
  const [loaded, finds, closet] = await Promise.all([loadClass(roomId), loadFinds().catch(() => null), closetOn().then((on) => on ? loadCounts() : null).catch(() => null)]);
  const { documents, topics } = loaded, remembers = await memoryOn();
  const ask = { ...askAbout(loaded), about: remembers ? aboutMe(user) : null, recall: remembers ? await recallRoom(roomId, topics).catch(() => null) : null };
  return Response.json({ ...await classMap(loaded), documents, topics, ask, proof: proofOf(topics, Date.now(), { finds: finds?.map((find) => find.id), closet: closet ?? undefined }) }, { headers: { "cache-control": "private, no-store" } });
}

/** A parent removes a class. The database notes each of its files in the same step, for the clean-up to remove. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ roomId: string }> }) {
  const { supabase, user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  const { roomId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(roomId)) return Response.json({ error: "Not found" }, { status: 404 });
  const { data, error } = await supabase.from("study_rooms").delete().eq("id", roomId).eq("owner_id", user.id).select("id").maybeSingle();
  if (error) return Response.json({ error: "The class was not removed. Try again." }, { status: 500 });
  if (!data) return Response.json({ error: "Not found" }, { status: 404 });
  await drainStorageCleanup(user.id).catch(() => undefined);
  return Response.json({ removed: roomId });
}

/** A parent sets the day of the test, or takes it away. */
export async function PATCH(request: Request, { params }: { params: Promise<{ roomId: string }> }) {
  const { supabase, user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  const { roomId } = await params, body = await request.json().catch(() => null) as { testDate?: unknown } | null;
  if (!/^[0-9a-f-]{36}$/i.test(roomId)) return Response.json({ error: "Not found" }, { status: 404 });
  if (!body || (body.testDate !== null && typeof body.testDate !== "string")) return Response.json({ error: "Choose a valid test date." }, { status: 400 });
  let testDate: string | null;
  try { testDate = parseTestDate(body.testDate); } catch { return Response.json({ error: "Choose a valid test date." }, { status: 400 }); }
  const { data, error } = await supabase.from("study_rooms").update({ test_date: testDate }).eq("id", roomId).eq("owner_id", user.id).select("id").maybeSingle();
  if (error) return Response.json({ error: "The test date was not saved. Try again." }, { status: 500 });
  return data ? Response.json({ testDate }) : Response.json({ error: "Not found" }, { status: 404 });
}
