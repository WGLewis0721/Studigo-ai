import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { readBearer } from "../bearer-auth";
import { clientFor } from "./bearer";

export async function createServerSupabaseClient() {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error("Supabase browser-safe environment variables are not configured");
  }

  const bearer = readBearer((await headers()).get("authorization"));
  if (bearer.kind !== "absent") return clientFor(url, anonKey, bearer.kind === "bearer" ? bearer.token : null);

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Server Components may be unable to persist refreshed cookies.
          // Middleware can be added later when auth UI is implemented.
        }
      }
    }
  });
}
