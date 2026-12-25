import { requireApiUser } from "@/lib/auth";
import { classMap, loadClass } from "@/lib/class-store";
import { closetOn } from "@/lib/closet-store";
import { loadCounts, loadFinds } from "@/lib/finds-store";
import { playFirst } from "@/lib/program-flags";
import { proofOf } from "@/lib/results";

export const runtime = "nodejs";

/** One class for the phone app: the trail, its files, and what the saved answers prove so far. */
export async function GET(_request: Request, { params }: { params: Promise<{ roomId: string }> }) {
  const { user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  const { roomId } = await params;
  if (!playFirst() || !/^[0-9a-f-]{36}$/i.test(roomId)) return Response.json({ error: "Not found" }, { status: 404 });
  const [loaded, finds, closet] = await Promise.all([loadClass(roomId), loadFinds().catch(() => null), closetOn().then((on) => on ? loadCounts() : null).catch(() => null)]);
  const { documents, topics } = loaded;
  return Response.json({ ...await classMap(loaded), documents, topics, proof: proofOf(topics, Date.now(), { finds: finds?.map((find) => find.id), closet: closet ?? undefined }) }, { headers: { "cache-control": "private, no-store" } });
}
