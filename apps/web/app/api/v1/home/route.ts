import { createFirstRoomAction } from "@/lib/actions/rooms";
import { requireApiUser } from "@/lib/auth";
import { readWorn } from "@/lib/closet";
import { closetOn, WORN_KEY } from "@/lib/closet-store";
import { loadCounts, loadFinds } from "@/lib/finds-store";
import { loadIsland } from "@/lib/home-store";
import { playFirst } from "@/lib/program-flags";
import { listRooms } from "@/lib/rooms";
import { itemKey } from "@/lib/skins";

export const runtime = "nodejs";

/** Studigo's island for the phone app: what the website's Home shows, worked out by the same code. */
export async function GET() {
  const { user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  if (!playFirst()) return Response.json({ error: "Not found" }, { status: 404 });
  // the wall and the closet are extras: the island opens without them
  const [island, finds, closet] = await Promise.all([listRooms().then((rooms) => loadIsland(rooms)), loadFinds().catch(() => null), closetOn().then((on) => on ? loadCounts() : null).catch(() => null)]);
  const worn = closet && readWorn(user.user_metadata?.[WORN_KEY]);
  return Response.json({ island, finds, closet, worn: worn ? itemKey(worn) : null }, { headers: { "cache-control": "private, no-store" } });
}

/** A new class. It needs a name and nothing else. */
export async function POST(request: Request) {
  const { user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  if (!playFirst()) return Response.json({ error: "Not found" }, { status: 404 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null, form = new FormData();
  for (const field of ["title", "subject", "topic", "objective"]) {
    const said = body?.[field];
    if (typeof said === "string") form.set(field, said.trim().slice(0, 300));
  }
  if (!form.get("title")) return Response.json({ error: "A class needs a name." }, { status: 400 });
  const made = await createFirstRoomAction(form);
  return made.roomId ? Response.json({ roomId: made.roomId }, { status: 201 }) : Response.json({ error: made.error ?? "That didn't work. Try again." }, { status: 400 });
}
