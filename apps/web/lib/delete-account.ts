import type { User } from "@supabase/supabase-js";

const FRESH_FOR = 10 * 60_000;
type Who = Pick<User, "app_metadata" | "last_sign_in_at">;

/** Someone who signs in with Google or Apple has no password to type. */
export const hasPassword = ({ app_metadata: { providers, provider } }: Who): boolean => (Array.isArray(providers) ? providers : [provider ?? "email"]).includes("email");
/** Without a password, a sign-in from the last few minutes is the proof that a grown-up is here. */
export const justSignedIn = ({ last_sign_in_at: at }: Who, now: number): boolean => Boolean(at) && now - Date.parse(at!) < FRESH_FOR;

export const DELETE_WORDS = {
  what: "Every class, file, gem and answer goes, here and on the website. It can't be undone. A study pack saved on another device stays there until someone removes it.",
  password: "The account's password",
  wrong: "That isn't this account's password. Nothing was deleted.",
  stale: "Sign out, sign in again, and then delete it. That way only you can.",
  failed: "It wasn't deleted. Try again in a minute."
} as const;
