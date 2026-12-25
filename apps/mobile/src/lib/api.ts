import { randomUUID } from "expo-crypto";
import { fetch as ask } from "expo/fetch";
import { supabase } from "./session";

const HOME = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");

async function studigo(path: string, init: RequestInit = {}): Promise<Response> {
  const send = async (token?: string) => {
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${token ?? "none"}`);
    return ask(HOME + path, { ...init, headers: Object.fromEntries(headers.entries()) } as Parameters<typeof ask>[1]) as unknown as Promise<Response>;
  };
  const first = await send((await supabase.auth.getSession()).data.session?.access_token);
  if (first.status !== 401) return first;
  // the token ran out while the phone was asleep
  const { data } = await supabase.auth.refreshSession();
  if (data.session) return send(data.session.access_token);
  await supabase.auth.signOut({ scope: "local" });
  return first;
}

/**
 * The game's rules are shared with the website and ask for "/api/...". Here those go to Studigo's server with this
 * student's sign-in. Nothing else on the network ever gets it.
 */
export function openTheLine() {
  const out = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => typeof input === "string" && input.startsWith("/api/") ? studigo(input, init) : out(input, init)) as typeof fetch;
  const crypto = (globalThis.crypto ??= {} as Crypto);
  crypto.randomUUID ??= randomUUID as Crypto["randomUUID"];
}
