import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { initialsFor, requireUser } from "@/lib/auth";
import { betaDeletionLabel } from "@/lib/account-retention";
import { listRooms } from "@/lib/rooms";
import { signOutAction } from "@/lib/actions/auth";
import { RAIL_COLLAPSED, RAIL_COOKIE } from "@/lib/rail";
import { aboutMe, memoryOn } from "@/lib/companion-memory";
import { AppShell } from "@/components/app-shell";
import { AboutMeProvider } from "@/components/memory/about-me";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const rooms = await listRooms();
  const collapsed = (await cookies()).get(RAIL_COOKIE)?.value === RAIL_COLLAPSED;
  const retention = await betaDeletionLabel(user.id);
  const about = await memoryOn() ? aboutMe(user) : null;

  return (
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
      <AboutMeProvider about={about}>{children}</AboutMeProvider>
    </AppShell>
  );
}
