import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { initialsFor, requireUser } from "@/lib/auth";
import { betaDeletionLabel } from "@/lib/account-retention";
import { listRooms } from "@/lib/rooms";
import { signOutAction } from "@/lib/actions/auth";
import { RAIL_COLLAPSED, RAIL_COOKIE } from "@/lib/rail";
import { AppShell } from "@/components/app-shell";
import { WardrobeProvider } from "@/components/rewards/wardrobe-provider";
import { loadWardrobe, rewardsOn } from "@/lib/rewards-store";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { Wardrobe } from "@/lib/wardrobe";

/** What he has on is an extra. If it cannot be read, the app opens without it. */
async function readWardrobe(userId: string): Promise<Wardrobe | null> {
  if (!rewardsOn()) return null;
  try {
    return await loadWardrobe(await createServerSupabaseClient(), userId);
  } catch (error) {
    console.error("Studigo's closet could not be read.", error);
    return null;
  }
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const rooms = await listRooms();
  const collapsed = (await cookies()).get(RAIL_COOKIE)?.value === RAIL_COLLAPSED;
  const [retention, wardrobe] = await Promise.all([betaDeletionLabel(user.id), readWardrobe(user.id)]);

  return (
    <WardrobeProvider initial={wardrobe}>
      <AppShell
        initialCollapsed={collapsed}
        rooms={rooms.map(({ id, title }) => ({ id, title }))}
        profile={{ initials: initialsFor(user), label: user.email ?? "Guest session" }}
        signOut={
          user.is_anonymous ? null : (
            <form action={signOutAction}>
              <button className="railSignOut" type="submit">
                Sign out
              </button>
            </form>
          )
        }
      >
        {retention ? <p className="betaRetention">{retention}</p> : null}
        {children}
      </AppShell>
    </WardrobeProvider>
  );
}
