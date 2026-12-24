import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AskGrownUp } from "@/components/play/ask-grown-up";
import { FirstClass } from "@/components/play/first-class";
import { createFirstRoomAction } from "@/lib/actions/rooms";
import { SAMPLE } from "@/lib/first-run";
import { loadAllowance } from "@/lib/membership-server";
import { playFirst } from "@/lib/program-flags";
import { listRooms } from "@/lib/rooms";

export const metadata: Metadata = { title: "New class · Studigo" };
export const dynamic = "force-dynamic";

/** A new class. The first visit meets Studigo; later ones go straight to the one question. */
export default async function NewClassPage() {
  if (!playFirst()) notFound();
  const [rooms, allowance] = await Promise.all([listRooms(), loadAllowance()]);
  if (!allowance.canAdd) return <AskGrownUp />;
  return <FirstClass firstTime={rooms.length === 0} onCreate={createFirstRoomAction} sample={SAMPLE} />;
}
