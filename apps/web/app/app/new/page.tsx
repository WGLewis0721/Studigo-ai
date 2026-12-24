import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FirstClass } from "@/components/play/first-class";
import { createFirstRoomAction } from "@/lib/actions/rooms";
import { SAMPLE } from "@/lib/first-run";
import { programFlag } from "@/lib/program-flags";
import { listRooms } from "@/lib/rooms";

export const metadata: Metadata = { title: "New class · Studigo" };
export const dynamic = "force-dynamic";

/** A new class. The first visit meets Studigo; later ones go straight to the one question. */
export default async function NewClassPage() {
  if (!programFlag("STUDIGO_PLAY_FIRST")) notFound();
  const rooms = await listRooms();
  return <FirstClass firstTime={rooms.length === 0} onCreate={createFirstRoomAction} sample={SAMPLE} />;
}
