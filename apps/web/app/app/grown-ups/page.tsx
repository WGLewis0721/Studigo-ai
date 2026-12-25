import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { signOutAction } from "@/lib/actions/auth";
import { requireUser } from "@/lib/auth";
import { hasPassword } from "@/lib/delete-account";
import { grownUpsFacts } from "@/lib/grown-ups-store";
import { playFirst, programFlag } from "@/lib/program-flags";
import { DeleteAccount } from "@/components/grown-ups/delete-account";
import { GrownUpsGate } from "@/components/grown-ups/door";
import { PlanView } from "@/components/grown-ups/plan-view";
import { ReportView, TonightView } from "@/components/grown-ups/report-view";
import { SignOutButton } from "@/components/sign-out-button";
import "@/components/grown-ups/grown-ups.css";

export const metadata: Metadata = { title: "Grown-ups · Studigo" };
export const dynamic = "force-dynamic";

export default async function GrownUpsPage() {
  if (!programFlag("STUDIGO_GROWN_UPS")) notFound();

  const user = await requireUser();
  // The game view has no sidebar, so the way back and the notice that sits there are shown here.
  const alone = playFirst();
  const { now, report, rooms, remembers, retention } = await grownUpsFacts(user);

  return (
    <GrownUpsGate>
      <div className="guPage">
        <header className="guHeader">
          {alone && <Link className="guLink" href="/app">Back to Studigo</Link>}
          {retention && <p className="guNote">{retention}</p>}
          <p className="guKicker">Grown-ups</p>
          <h1>What your child can really do</h1>
        </header>

        {rooms.length === 0 ? (
          <p className="guBody">
            No study rooms yet. Make one from <Link className="guLink" href="/app">your rooms</Link> and this page fills in.
          </p>
        ) : (
          <>
            <TonightView tonight={report.tonight} />
            <ReportView classes={report.classes} howKnown={report.howKnown} />
            <PlanView rooms={rooms} now={now} />
          </>
        )}

        <section className="guAccount" aria-labelledby="grown-ups-account">
          <h2 className="guSectionTitle" id="grown-ups-account">Account</h2>
          <p className="guBody">{user.is_anonymous ? "This is a guest session. Make an account to keep this work." : `Signed in as ${user.email}.`}</p>
          <p className="guBody"><Link className="guLink" href="/pack" prefetch={false}>Study packs saved on this device</Link></p>
          {remembers && <p className="guBody"><Link className="guLink" href="/app/memory">What Studigo remembers about your child</Link>. All of it is on that page, and you can wipe it there.</p>}
          {!user.is_anonymous && (
            <>
              <form action={signOutAction}>
                <SignOutButton className="guButton" />
              </form>
              <DeleteAccount password={hasPassword(user)} />
            </>
          )}
        </section>
      </div>
    </GrownUpsGate>
  );
}
