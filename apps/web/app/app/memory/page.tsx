import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { aboutMe, memoryOn, rememberedRooms } from "@/lib/companion-memory";
import { Memory } from "@/components/memory/memory";
import { AboutMeScreen } from "@/components/play/me";
import { playFirst } from "@/lib/program-flags";

export const metadata: Metadata = { title: "What Studigo remembers · Studigo" };
export const dynamic = "force-dynamic";

export default async function MemoryPage() {
  const user = await requireUser();
  if (!await memoryOn()) notFound();
  const { rooms, more } = await rememberedRooms();
  if (playFirst()) return <AboutMeScreen about={aboutMe(user)} rooms={rooms} />;
  return <div className="pageWrap"><Memory about={aboutMe(user)} rooms={rooms} more={more} /></div>;
}
