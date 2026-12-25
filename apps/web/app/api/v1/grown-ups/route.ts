import { requireApiUser } from "@/lib/auth";
import { grownUpsFacts } from "@/lib/grown-ups-store";
import { programFlag } from "@/lib/program-flags";

export const runtime = "nodejs";

/** What a parent is told, for the phone app. */
export async function GET() {
  if (!programFlag("STUDIGO_GROWN_UPS")) return Response.json({ error: "Not found" }, { status: 404 });
  const { user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  return Response.json(await grownUpsFacts(user), { headers: { "cache-control": "private, no-store" } });
}
