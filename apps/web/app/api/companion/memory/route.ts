import { NOTHING_YET, changeAboutMe } from "@studigo/learning";
import { requireApiUser } from "@/lib/auth";
import { aboutMe, memoryOn, saveAboutMe } from "@/lib/companion-memory";
import { createServiceSupabaseClient } from "@/lib/supabase/service";

export const runtime = "nodejs";

const missing = () => Response.json({ error: "Not found" }, { status: 404 });
const unsaved = () => Response.json({ error: "That didn't save. Try it again." }, { status: 503 });

/** What the student told Studigo. */
export async function GET() {
  const { user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  if (!await memoryOn()) return missing();
  return Response.json(aboutMe(user));
}

/** Changes one or more things. Anything he is not allowed to remember is refused, not trimmed. */
export async function PATCH(request: Request) {
  const { user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  if (!await memoryOn()) return missing();
  const next = changeAboutMe(aboutMe(user), await request.json().catch(() => null));
  if (!next) return Response.json({ error: "Studigo can't remember that." }, { status: 400 });
  try { await saveAboutMe(createServiceSupabaseClient(), user.id, next); } catch { return unsaved(); }
  return Response.json(next);
}

/** Forgets all of it. */
export async function DELETE() {
  const { user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  if (!await memoryOn()) return missing();
  try { await saveAboutMe(createServiceSupabaseClient(), user.id, null); } catch { return unsaved(); }
  return Response.json(NOTHING_YET);
}
