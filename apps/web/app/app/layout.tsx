import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { initialsFor, requireUser } from "@/lib/auth";
import { betaDeletionLabel } from "@/lib/account-retention";
import { listRooms } from "@/lib/rooms";
import { signOutAction } from "@/lib/actions/auth";
import { RAIL_COLLAPSED, RAIL_COOKIE } from "@/lib/rail";
import { readWorn } from "@/lib/closet";
import { WORN_KEY } from "@/lib/closet-store";
import { aboutMe, memoryOn } from "@/lib/companion-memory";
import { AppShell } from "@/components/app-shell";
import { LiveStudigo } from "@/components/companion/live-studigo";
import { AboutMeProvider } from "@/components/memory/about-me";
import { SignOutButton } from "@/components/sign-out-button";
import { playFirst, programFlag } from "@/lib/program-flags";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const about = await memoryOn() ? aboutMe(user) : null;
  // The game fills the window. Account things live in the grown-ups area.
  if (playFirst()) return <AboutMeProvider about={about}>{programFlag("STUDIGO_COMPANION_3D") ? <LiveStudigo worn={readWorn(user.user_metadata?.[WORN_KEY])}>{children}</LiveStudigo> : children}</AboutMeProvider>;
  const rooms = await listRooms();
  const collapsed = (await cookies()).get(RAIL_COOKIE)?.value === RAIL_COLLAPSED;
  const retention = await betaDeletionLabel(user.id);

  return (
    <AppShell
      initialCollapsed={collapsed}
      rooms={rooms.map(({ id, title }) => ({ id, title }))}
      profile={{ initials: initialsFor(user), label: user.email ?? "Guest session" }}
      grownUps={programFlag("STUDIGO_GROWN_UPS")}
      signOut={
        user.is_anonymous ? null : (
          <form action={signOutAction}>
            <SignOutButton className="railSignOut" />
          </form>
        )
      }
    >
      {retention ? <p className="betaRetention">{retention}</p> : null}
      <AboutMeProvider about={about}>{children}</AboutMeProvider>
    </AppShell>
  );
}
