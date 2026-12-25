import { requireApiUser } from "@/lib/auth";
import { mayWear, readWorn } from "@/lib/closet";
import { closetOn, saveWorn } from "@/lib/closet-store";
import { countsFor } from "@/lib/finds-store";
import { createServiceSupabaseClient } from "@/lib/supabase/service";

export const runtime = "nodejs";

/** Puts something on Studigo, or takes it off. Only what their own answers have opened. */
export async function PUT(request: Request) {
  const { supabase, user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  if (!await closetOn()) return Response.json({ error: "Not found" }, { status: 404 });
  const body = await request.json().catch(() => null) as { worn?: unknown } | null;
  const worn = readWorn(body?.worn);
  if (!body || (body.worn !== null && !worn)) return Response.json({ error: "That isn't something he can wear." }, { status: 400 });
  try {
    if (worn && !mayWear(worn, await countsFor(supabase, user.id))) return Response.json({ error: "That one isn't open yet." }, { status: 403 });
    await saveWorn(createServiceSupabaseClient(), user.id, worn);
  } catch { return Response.json({ error: "That didn't save. Try it again." }, { status: 503 }); }
  return Response.json({ worn: body.worn });
}
