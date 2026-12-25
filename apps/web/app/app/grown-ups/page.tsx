import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { signOutAction } from "@/lib/actions/auth";
import { requireUser } from "@/lib/auth";
import { grownUpsReport } from "@/lib/grown-ups-report";
import { betaDeletionLabel } from "@/lib/account-retention";
import { memoryOn } from "@/lib/companion-memory";
import { planCard } from "@/lib/membership";
import { loadAllowance, loadOffer, settleCheckout } from "@/lib/membership-server";
import { playFirst, programFlag } from "@/lib/program-flags";
import { listRooms, listTopics, type Topic } from "@/lib/rooms";
import { GrownUpsGate } from "@/components/grown-ups/door";
import { testDateOf } from "@/components/grown-ups/plan-choices";
import { MembershipCard } from "@/components/grown-ups/membership-card";
import { PlanView, type PlanRoom } from "@/components/grown-ups/plan-view";
import { ReportView, TonightView } from "@/components/grown-ups/report-view";
import { SignOutButton } from "@/components/sign-out-button";
import "@/components/grown-ups/grown-ups.css";

export const metadata: Metadata = { title: "Grown-ups · Studigo" };
export const dynamic = "force-dynamic";

/** A class whose history cannot be read is reported as such, never as an empty one. */
async function readTopics(roomId: string): Promise<Topic[] | null> {
  try {
    return await listTopics(roomId);
  } catch {
    return null;
  }
}

export default async function GrownUpsPage({ searchParams }: { searchParams: Promise<{ plan?: string | string[] }> }) {
  if (!programFlag("STUDIGO_GROWN_UPS")) notFound();

  const user = await requireUser();
  const now = Date.now();
  // Coming back from paying: settle it first, so the page below already shows the plan.
  const { plan: paid } = await searchParams;
  const settled = typeof paid === "string" ? await settleCheckout(paid, user.id) : null;
  const allowance = await loadAllowance(), card = planCard(allowance);
  const offer = card?.action === "buy" ? await loadOffer() : null;
  const rooms = await listRooms();
  const topicsByRoom = new Map<string, Topic[] | null>(
    await Promise.all(rooms.map(async (room) => [room.id, await readTopics(room.id)] as const))
  );
  // The game view has no sidebar, so the way back and the notice that sits there are shown here.
  const alone = playFirst();
  const remembers = await memoryOn();
  const retention = alone ? await betaDeletionLabel(user.id) : null;
  const report = grownUpsReport(rooms, topicsByRoom, now);
  const planRooms: PlanRoom[] = rooms.map((room) => ({
    id: room.id,
    title: room.title,
    testDate: testDateOf(room.test_date),
    topics: topicsByRoom.get(room.id) ?? null
  }));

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
            <PlanView rooms={planRooms} now={now} />
          </>
        )}

        {card && <MembershipCard card={card} offer={offer} news={!settled ? null : allowance.plan ? "paid" : allowance.state === "ended" ? null : "waiting"} />}

        <section className="guAccount" aria-labelledby="grown-ups-account">
          <h2 className="guSectionTitle" id="grown-ups-account">Account</h2>
          <p className="guBody">{user.is_anonymous ? "This is a guest session. Make an account to keep this work." : `Signed in as ${user.email}.`}</p>
          <p className="guBody"><Link className="guLink" href="/pack" prefetch={false}>Study packs saved on this device</Link></p>
          {remembers && <p className="guBody"><Link className="guLink" href="/app/memory">What Studigo remembers about your child</Link>. All of it is on that page, and you can wipe it there.</p>}
          {!user.is_anonymous && (
            <form action={signOutAction}>
              <SignOutButton className="guButton" />
            </form>
          )}
        </section>
      </div>
    </GrownUpsGate>
  );
}
