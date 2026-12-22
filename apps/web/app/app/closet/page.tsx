import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Closet } from "@/components/rewards/closet";
import { rewardsOn } from "@/lib/rewards-store";

export const metadata: Metadata = { title: "Studigo's closet · Studigo" };
export const dynamic = "force-dynamic";

export default async function ClosetPage({ searchParams }: { searchParams: Promise<{ room?: string }> }) {
  if (!rewardsOn()) notFound();
  const { room } = await searchParams;
  return (
    <div className="pageWrap">
      <Closet backTo={room && /^[0-9a-f-]{36}$/i.test(room) ? `/app/rooms/${room}` : "/app"} />
    </div>
  );
}
