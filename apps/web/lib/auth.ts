import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { serverLocalSession } from './local-beta-context';
import { isSignedInAccount } from "./account-kind";

export async function getUser(): Promise<User | null> {
  const local = await serverLocalSession();
  if (local) return { id:local.id, app_metadata:{},user_metadata:{full_name:'Local beta'},aud:'local-beta',created_at:'2026-10-01T00:00:00Z',is_anonymous:true } as User;
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null;
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.auth.getUser();
  return isSignedInAccount(data.user) ? data.user : null;
}

/**
 * For pages and server actions. Middleware already redirects signed-out
 * visitors (including Supabase anonymous sessions) to /login; this redirect is
 * the fallback for a request middleware didn't run in front of.
 */
export async function requireUser(): Promise<User> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

/** For route handlers, which answer with 401 rather than a redirect. A token in the request decides who is asking, before any cookie. */
export async function requireApiUser() {
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user || !isSignedInAccount(data.user)) {
    return { supabase, user: null, unauthorized: Response.json({ error: "Unauthorized" }, { status: 401 }) } as const;
  }
  return { supabase, user: data.user, unauthorized: null } as const;
}

export function initialsFor(user: User) {
  const source = (user.user_metadata?.full_name as string | undefined) || user.email || "?";
  const parts = source.replace(/@.*/, "").split(/[.\s_-]+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : source.slice(0, 2);
  return letters.toUpperCase();
}
