import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { listRooms } from "@/lib/rooms";
import { loadHello, loadIsland, loadNext } from "@/lib/home-store";
import { CreateRoomForm } from "@/components/create-room-form";
import { FirstRoomSetup, HomeHero } from "@/components/app-home";
import { programFlag } from "@/lib/program-flags";
import { RoomCardLink } from "@/components/room-card-link";
import { closetOn } from "@/lib/closet-store";
import { loadFinds } from "@/lib/finds-store";
import { HomeWall } from "@/components/play/finds";
import { PlayHome } from "@/components/play/home";
import { playFirst } from "@/lib/program-flags";

export const metadata: Metadata = { title: "Study rooms · Studigo" };
export const dynamic = "force-dynamic";

function formatTestDate(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  const days = Math.ceil((date.getTime() - Date.now()) / 86_400_000);
  const label = date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  if (days < 0) return `Test was ${label}`;
  if (days === 0) return "Test is today";
  return `${days} day${days === 1 ? "" : "s"} to ${label}`;
}

/** What stands in the alcoves on his island. It arrives after the rest, and Home is whole without it. */
async function Wall() {
  const found = await loadFinds().catch(() => null);
  return found?.length ? <HomeWall found={found.map((find) => find.id)} /> : null;
}

/** Home when STUDIGO_PLAY_FIRST is on. The same facts as the page below, said by Studigo. */
async function playHome(rooms: Awaited<ReturnType<typeof listRooms>>) {
  const island = await loadIsland(rooms);
  if (!island) redirect("/app/new");
  return (
    <PlayHome
      {...island}
      closetHref={await closetOn() ? "/app/closet" : undefined}
      findsHref={programFlag("STUDIGO_LEARNER_PROFILE") ? "/app/finds" : undefined}
      wall={<Suspense fallback={null}><Wall /></Suspense>}
      grownUpsHref="/app/grown-ups"
    />
  );
}

export default async function RoomsPage() {
  const rooms = await listRooms();
  if (playFirst()) return playHome(rooms);

  if (rooms.length === 0) {
    return (
      <div className="pageWrap">
        <FirstRoomSetup companion3d={programFlag("STUDIGO_COMPANION_3D")} />
      </div>
    );
  }

  const next = await loadNext(rooms);
  const hello = next && await loadHello(next.roomId);

  return (
    <div className="pageWrap">
      {next && <HomeHero next={next} hello={hello} companion3d={programFlag("STUDIGO_COMPANION_3D")} />}

      <div className="roomsHeading">
        <div>
          <span className="tinyLabel">YOUR STUDY ROOMS</span>
          <h2>Each room holds one test.</h2>
        </div>
      </div>

      <div className="roomsLayout">
        <section className="roomsGrid" aria-label="Study rooms">
          {rooms.map((room) => {
            const testLabel = formatTestDate(room.test_date);
            return (
              <RoomCardLink key={room.id} roomId={room.id} href={`/app/rooms/${room.id}`}>
                <span className="roomCardMeta">
                  {[room.subject, room.course_name].filter(Boolean).join(" · ") || "STUDY ROOM"}
                </span>
                <strong>{room.title}</strong>
                <div className="roomCardFooter">
                  <span>
                    {room.document_count} {room.document_count === 1 ? "source" : "sources"}
                  </span>
                  {testLabel && <b>{testLabel}</b>}
                </div>
              </RoomCardLink>
            );
          })}
        </section>

        <CreateRoomForm />
      </div>
    </div>
  );
}
