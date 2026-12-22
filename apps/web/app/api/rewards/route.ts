import { requireApiUser } from "@/lib/auth";
import { assertRoomAccess } from "@/lib/retrieval";
import { NotEarnedError, loadWardrobe, markRevealed, rewardsOn, settleRoom, wear } from "@/lib/rewards-store";
import { createServiceSupabaseClient } from "@/lib/supabase/service";
import type { Wardrobe } from "@/lib/wardrobe";

export const runtime = "nodejs";

const send = (wardrobe: Wardrobe) => Response.json(wardrobe, { headers: { "Cache-Control": "private, no-store" } });
const off = () => Response.json({ error: "Not found" }, { status: 404 });
const failed = (error: unknown) => {
  if (error instanceof NotEarnedError) return Response.json({ error: error.message }, { status: 409 });
  console.error("Rewards request failed.", error);
  return Response.json({ error: "Studigo couldn't reach his closet. Try again in a bit." }, { status: 503 });
};

export async function GET() {
  const { supabase, user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  if (!rewardsOn()) return off();
  try { return send(await loadWardrobe(supabase, user.id)); } catch (error) { return failed(error); }
}

/** "Look at this room again." The server decides whether anything was won. */
export async function POST(request: Request) {
  const { supabase, user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  if (!rewardsOn()) return off();
  const body = await request.json().catch(() => null);
  if (typeof body?.roomId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.roomId) || !await assertRoomAccess(supabase, body.roomId)) {
    return Response.json({ error: "Study Room not found" }, { status: 404 });
  }
  try { return send(await settleRoom({ supabase, service: createServiceSupabaseClient(), userId: user.id, roomId: body.roomId })); } catch (error) { return failed(error); }
}

/** Changes what he has on, or marks wins as seen. */
export async function PATCH(request: Request) {
  const { user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  if (!rewardsOn()) return off();
  const body = await request.json().catch(() => null) as { wearing?: unknown; revealed?: unknown } | null;
  const wearing = body?.wearing, revealed = body?.revealed;
  const changes = wearing === null || typeof wearing === "string";
  const seen = Array.isArray(revealed) && revealed.length <= 50 && revealed.every((id) => typeof id === "string");
  if ((wearing !== undefined && !changes) || (revealed !== undefined && !seen) || (!changes && !seen)) return Response.json({ error: "Pick something from the closet." }, { status: 400 });
  try {
    const service = createServiceSupabaseClient();
    let wardrobe: Wardrobe | null = null;
    if (seen) wardrobe = await markRevealed(service, user.id, revealed as string[]);
    if (changes) wardrobe = await wear(service, user.id, wearing as string | null);
    return send(wardrobe!);
  } catch (error) { return failed(error); }
}
