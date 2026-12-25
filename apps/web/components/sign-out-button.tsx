"use client";

import { clearPacks } from "@/lib/study-pack-store";

/** Saved packs hold a child's class material, so they leave this device with the account. */
export function SignOutButton({ className }: { className: string }) {
  return (
    <button className={className} type="submit" onClick={() => void clearPacks().catch(() => undefined)}>
      Sign out
    </button>
  );
}
