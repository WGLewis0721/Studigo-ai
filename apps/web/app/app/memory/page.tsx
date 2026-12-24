import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { aboutMe, memoryOn, recallRoom } from "@/lib/companion-memory";
import { stampsFor } from "@/lib/progress-view";
import { listRooms, listTopics } from "@/lib/rooms";
import { Memory, type RememberedRoom } from "@/components/memory/memory";
import { AboutMeScreen } from "@/components/play/me";
import { playFirst } from "@/lib/program-flags";

export const metadata: Metadata = { title: "What Studigo remembers · Studigo" };
export const dynamic = "force-dynamic";

/** Reading a room's history takes a few queries, so only the latest rooms are read here. The rest are one tap away. */
const ROOMS_SHOWN = 6;

export default async function MemoryPage() {
  const user = await requireUser();
  if (!await memoryOn()) notFound();
  const all = await listRooms();
  const recent = [...all].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, ROOMS_SHOWN);
  const rooms = await Promise.all(recent.map(async ({ id, title }): Promise<RememberedRoom> => {
    try {
      const topics = await listTopics(id);
      const stamps = topics.flatMap((topic) => topic.canonical?.profile ? stampsFor(topic.canonical.profile) : []).filter((stamp) => stamp.earned).length;
      return { id, title, stamps, recall: await recallRoom(id, topics) };
    } catch {
      return { id, title, stamps: 0, recall: null, unread: true };
    }
  }));
  if (playFirst()) return <AboutMeScreen about={aboutMe(user)} rooms={rooms} />;
  return <div className="pageWrap"><Memory about={aboutMe(user)} rooms={rooms} more={all.length - rooms.length} /></div>;
}
