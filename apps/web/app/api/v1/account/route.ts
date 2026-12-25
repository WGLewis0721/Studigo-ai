import { createClient } from "@supabase/supabase-js";
import { requireApiUser } from "@/lib/auth";
import { DELETE_WORDS, hasPassword, justSignedIn } from "@/lib/delete-account";
import { programFlag } from "@/lib/program-flags";
import { createServiceSupabaseClient } from "@/lib/supabase/service";

export const runtime = "nodejs";

/**
 * A grown-up deletes the account they are signed in to, and nothing else can be named here. The database takes every
 * row with it and notes each uploaded file, which the nightly clean-up then removes from storage.
 */
export async function DELETE(request: Request) {
  if (!programFlag("STUDIGO_GROWN_UPS")) return Response.json({ error: "Not found" }, { status: 404 });
  const { supabase, user, unauthorized } = await requireApiUser();
  if (!user) return unauthorized;
  const { password } = await request.json().catch(() => ({})) as { password?: unknown };
  if (hasPassword(user)) {
    if (typeof password !== "string" || !password || !user.email) return Response.json({ error: DELETE_WORDS.wrong }, { status: 403 });
    const door = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await door.auth.signInWithPassword({ email: user.email, password });
    if (error && error.code !== "invalid_credentials") return Response.json({ error: DELETE_WORDS.failed }, { status: 503 });
    if (error || data.user?.id !== user.id) return Response.json({ error: DELETE_WORDS.wrong }, { status: 403 });
  } else if (!justSignedIn(user, Date.now())) return Response.json({ error: DELETE_WORDS.stale }, { status: 403 });

  const { error } = await createServiceSupabaseClient().auth.admin.deleteUser(user.id);
  if (error) {
    console.error("Account deletion failed", { status: error.status, code: error.code });
    return Response.json({ error: DELETE_WORDS.failed }, { status: 500 });
  }
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  return Response.json({ deleted: true });
}
