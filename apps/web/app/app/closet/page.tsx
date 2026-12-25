import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Closet } from "@/components/play/closet";
import { requireUser } from "@/lib/auth";
import { closetOn } from "@/lib/closet-store";
import { loadCounts } from "@/lib/finds-store";

export const metadata: Metadata = { title: "Studigo's closet · Studigo" };
export const dynamic = "force-dynamic";

export default async function ClosetPage() {
  await requireUser();
  const counts = await closetOn() ? await loadCounts() : null;
  if (!counts) redirect("/app");
  return <Closet counts={counts} backHref="/app" />;
}
