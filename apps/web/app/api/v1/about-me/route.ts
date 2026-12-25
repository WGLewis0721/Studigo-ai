import { requireApiUser } from "@/lib/auth";
import { aboutMe, memoryOn, rememberedRooms } from "@/lib/companion-memory";
import { playFirst } from "@/lib/program-flags";

export const runtime = "nodejs";

/** Everything Studigo remembers, for the phone app. Changing it goes through /api/companion/memory, like on the website. */
export async function GET() {
  const { user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  if (!playFirst() || !await memoryOn()) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ about: aboutMe(user), rooms: (await rememberedRooms()).rooms }, { headers: { "cache-control": "private, no-store" } });
}
