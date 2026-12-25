import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Finds } from "@/components/play/finds";
import { requireUser } from "@/lib/auth";
import { loadFinds } from "@/lib/finds-store";

export const metadata: Metadata = { title: "Your finds · Studigo" };
export const dynamic = "force-dynamic";

export default async function FindsPage() {
  await requireUser();
  const found = await loadFinds();
  if (!found) redirect("/app");
  return <Finds found={found.map((find) => find.id)} backHref="/app" />;
}
