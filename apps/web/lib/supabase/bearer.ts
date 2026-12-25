import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * A request that brings its own token, like the iPhone app's, is answered as that person and never as whoever
 * the cookies belong to. A token that is malformed or not real is nobody.
 */
export function clientFor(url: string, anonKey: string, token: string | null): SupabaseClient {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: token ? { Authorization: `Bearer ${token}` } : {} }
  });
  const ask = client.auth.getUser.bind(client.auth);
  client.auth.getUser = (jwt) => ask(jwt ?? token ?? "none");
  return client;
}
