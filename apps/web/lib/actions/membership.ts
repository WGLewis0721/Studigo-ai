"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { checkoutUrl, loadAllowance, loadOffer, portalUrl } from "@/lib/membership-server";
import { programFlag } from "@/lib/program-flags";

export type PlanState = { error?: string };
const LATER = "That page did not open. Nothing was charged. Try again in a moment.";

/** The address the family is on, so they come back to the same one. */
async function origin(): Promise<string> {
  const head = await headers(), host = head.get("host") ?? "";
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) throw new Error("no host");
  return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https"}://${host}`;
}

export async function startPlanAction(): Promise<PlanState> {
  const user = await requireUser();
  if (!programFlag("STUDIGO_FAMILY_PLAN") || user.is_anonymous) return { error: "Make an account first, so the plan has somewhere to live." };
  const allowance = await loadAllowance();
  if (!allowance.known) return { error: LATER };
  if (allowance.plan) return { error: "You already have the family plan. There is nothing more to buy." };
  const offer = await loadOffer();
  if (!offer) return { error: "The family plan is not on sale yet." };
  if (offer === "unreachable") return { error: LATER };
  let url: string;
  try { url = await checkoutUrl(user.id, await origin()); } catch { return { error: LATER }; }
  redirect(url);
}

export async function managePlanAction(): Promise<PlanState> {
  const user = await requireUser();
  let url: string;
  try { url = await portalUrl(user.id, await origin()); } catch { return { error: "That page did not open. Nothing was changed. Try again in a moment." }; }
  redirect(url);
}
