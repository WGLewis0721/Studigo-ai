import { createClient, isAuthRetryableFetchError, type Session } from "@supabase/supabase-js";
import { File } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";

const PART = 1800;
/** The sign-in, in the phone's keychain. A session is longer than one entry holds, so it is kept in parts. */
const keychain = {
  async getItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(`${key}.parts`) ?? 0);
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)));
    return count && parts.every((part) => part !== null) ? parts.join("") : null;
  },
  async setItem(key: string, value: string) {
    const parts = value.match(new RegExp(`[\\s\\S]{1,${PART}}`, "g")) ?? [];
    await Promise.all(parts.map((part, i) => SecureStore.setItemAsync(`${key}.${i}`, part)));
    await SecureStore.setItemAsync(`${key}.parts`, String(parts.length));
  },
  async removeItem(key: string) {
    const count = Number(await SecureStore.getItemAsync(`${key}.parts`) ?? 0);
    await SecureStore.deleteItemAsync(`${key}.parts`);
    await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.deleteItemAsync(`${key}.${i}`)));
  }
};

const KEPT = "studigo-auth-token";
/** The same account as the website. Both values are public: what a student can see is decided on the server. */
export const supabase = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321", process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "missing", {
  auth: { storageKey: KEPT, ...(Platform.OS === "web" ? {} : { storage: keychain }), autoRefreshToken: true, persistSession: true, detectSessionInUrl: false }
});
if (Platform.OS !== "web") AppState.addEventListener("change", (state) => { if (state === "active") void supabase.auth.startAutoRefresh(); else void supabase.auth.stopAutoRefresh(); });

/** A file picked on the phone, in the shape the website's upload code expects. */
export type Picked = { name: string; size: number; type: string; uri: string; /** Set on the web, where there is no path. */ file?: Blob; /** Set for a page the app writes itself. */ bytes?: Uint8Array };
const bytesOf = async (picked: Picked) => picked.bytes ?? (picked.file ? picked.file.arrayBuffer() : new File(picked.uri).arrayBuffer());

/** What the shared upload code asks for. Storage on a phone takes bytes, not a browser's File. */
export const createBrowserSupabaseClient = () => ({
  storage: {
    from: (bucket: string) => ({
      uploadToSignedUrl: async (path: string, token: string, file: unknown, options: { contentType: string }) =>
        supabase.storage.from(bucket).uploadToSignedUrl(path, token, await bytesOf(file as Picked), options)
    })
  }
});

/** This student's token. With no internet and an old token there is none to be had, and waiting half a minute to hear that helps nobody. */
export const token = () => Promise.race([
  supabase.auth.getSession().then(({ data }) => data.session?.access_token),
  new Promise<never>((_, no) => setTimeout(() => no(new Error("No internet")), 6_000))
]);
/** A new token. Undefined when Studigo could not be reached: that is no reason to sign a child out. */
export async function renew(): Promise<string | null | undefined> {
  const { data, error } = await supabase.auth.refreshSession();
  return data.session?.access_token ?? (isAuthRetryableFetchError(error) ? undefined : null);
}

/** Undefined while the keychain is being read. Whoever was signed in stays signed in with no internet, however old their token is. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null>();
  useEffect(() => {
    const kept = Platform.OS === "web" ? Promise.resolve(localStorage.getItem(KEPT)) : keychain.getItem(KEPT);
    void kept.then((raw) => raw ? JSON.parse(raw) as Session : null).catch(() => null).then((was) => setSession((now) => now ?? was));
    return supabase.auth.onAuthStateChange((event, next) => { if (next || event === "SIGNED_OUT") setSession(next); }).data.subscription.unsubscribe;
  }, []);
  return session;
}
