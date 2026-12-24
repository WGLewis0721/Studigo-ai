import { createHash } from "node:crypto";
import { cache } from "react";
import { appleSubjects, fromRevenueCat, fromStripe, offerFrom, readAllowance, stripeSubject, UNKNOWN, type Allowance, type Membership, type MembershipSource, type Offer } from "./membership";
import { signatureOk } from "./notice-signature";
import { programFlag } from "./program-flags";
import { createServerSupabaseClient } from "./supabase/server";
import { createServiceSupabaseClient } from "./supabase/service";

/**
 * Who has the family plan. Studigo's own database is the record. Stripe (web) and RevenueCat (Apple) are
 * asked for the current state each time they say something changed, and that answer is what gets saved. Server only.
 */

const STRIPE_VERSION = "2026-12-16.endive";
const BODY_LIMIT = 256_000;

/** Tests point these at a stand-in on the same computer. A key is never sent to any other address. */
function address(name: "STRIPE_API_BASE" | "REVENUECAT_API_BASE", real: string): string {
  const other = process.env[name] ?? "";
  return process.env.VERCEL_ENV !== "production" && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(other) ? other : real;
}

class PaymentServiceError extends Error {}

async function ask(url: string, key: string, init: { form?: Record<string, string>; headers?: Record<string, string> } = {}): Promise<unknown> {
  const response = await fetch(url, {
    method: init.form ? "POST" : "GET", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5_000),
    headers: { Authorization: `Bearer ${key}`, ...init.headers, ...(init.form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    ...(init.form ? { body: new URLSearchParams(init.form).toString() } : {})
  });
  // The body can name the family's payment details, so only the status is kept.
  if (!response.ok) throw new PaymentServiceError(`payment service answered ${response.status}`);
  return response.json();
}

const stripeKey = () => process.env.STRIPE_SECRET_KEY ?? "";
/** The same request with the same `once` gets the same answer from Stripe, so a second tap can never start a second payment. */
const stripe = (path: string, form?: Record<string, string>, once = "") =>
  ask(`${address("STRIPE_API_BASE", "https://api.stripe.com")}/v1/${path}`, stripeKey(), {
    form, headers: { "Stripe-Version": STRIPE_VERSION, ...(form && once ? { "Idempotency-Key": createHash("sha256").update(JSON.stringify([path, form, once])).digest("hex") } : {}) }
  });

async function save(source: MembershipSource, eventId: string, membership: Membership, seenAt: Date): Promise<string> {
  const { data, error } = await createServiceSupabaseClient().rpc("record_membership", {
    p_event_id: eventId.slice(0, 255), p_source: source, p_subscription_ref: membership.subscriptionRef, p_owner_id: membership.ownerId,
    p_customer_ref: membership.customerRef, p_state: membership.state, p_renews: membership.renews, p_ends_at: membership.endsAt, p_seen_at: seenAt.toISOString()
  });
  if (error) throw new Error(`membership not saved: ${error.code ?? "unknown"}`);
  // Both mean somebody may be paying for something they cannot use. The event is saved with its subscription, so support can end it.
  if (membership.state !== "ended" && (data === "no_account" || data === "second_plan")) console.error("membership needs a person", { outcome: data, event: eventId });
  return String(data);
}

/** The time is taken before asking, so a slow answer can never look newer than a later one. */
async function refreshStripe(subscriptionId: string, eventId: string): Promise<{ outcome: string; ownerId: string | null }> {
  const seenAt = new Date(), membership = fromStripe(await stripe(`subscriptions/${encodeURIComponent(subscriptionId)}`));
  return membership ? { outcome: await save("web", eventId, membership, seenAt), ownerId: membership.ownerId } : { outcome: "not_ours", ownerId: null };
}

async function refreshApple(ownerId: string, eventId: string): Promise<string> {
  const seenAt = new Date();
  const answer = await ask(`${address("REVENUECAT_API_BASE", "https://api.revenuecat.com")}/v1/subscribers/${encodeURIComponent(ownerId)}`, process.env.REVENUECAT_SECRET_KEY ?? "");
  const membership = fromRevenueCat(answer, ownerId, process.env.REVENUECAT_ENTITLEMENT || "family", seenAt.getTime());
  return membership ? save("apple", eventId, membership, seenAt) : "not_ours";
}

type Notice = { header: string; secret: string | undefined; handle: (event: unknown, id: string) => Promise<string> };

/** Shared by both services. A bad signature is refused; a failure on our side answers 500, so the service sends it again. */
async function receive(request: Request, { header, secret, handle }: Notice): Promise<Response> {
  if (!secret) return Response.json({ error: "Not found" }, { status: 404 });
  if (Number(request.headers.get("content-length") ?? 0) > BODY_LIMIT) return Response.json({ error: "Too large" }, { status: 413 });
  const raw = await request.text();
  if (raw.length > BODY_LIMIT) return Response.json({ error: "Too large" }, { status: 413 });
  if (!signatureOk(request.headers.get(header), raw, secret, Math.floor(Date.now() / 1000))) return Response.json({ error: "Bad signature" }, { status: 400 });
  let event: { id?: unknown; event?: { id?: unknown } };
  try { event = JSON.parse(raw); } catch { return Response.json({ error: "Bad request" }, { status: 400 }); }
  const id = event?.id ?? event?.event?.id;
  if (typeof id !== "string" || !id) return Response.json({ error: "Bad request" }, { status: 400 });
  try {
    return Response.json({ outcome: await handle(event, id) });
  } catch (error) {
    console.error("membership notice failed", { id, reason: error instanceof Error ? error.message : "unknown" });
    return Response.json({ error: "Try again" }, { status: 500 });
  }
}

export const receiveStripe = (request: Request) => receive(request, {
  header: "stripe-signature", secret: process.env.STRIPE_WEBHOOK_SECRET,
  handle: async (event, id) => {
    const subject = stripeSubject(event);
    return subject ? (await refreshStripe(subject, id)).outcome : "ignored";
  }
});

export const receiveRevenueCat = (request: Request) => receive(request, {
  header: "x-revenuecat-webhook-signature", secret: process.env.REVENUECAT_WEBHOOK_SECRET,
  handle: async (event, id) => {
    const outcomes: string[] = [];
    for (const ownerId of appleSubjects(event)) outcomes.push(await refreshApple(ownerId, id));
    return outcomes.join(",") || "ignored";
  }
});

/** What this signed-in family can do. A failed read locks nothing on screen; the database still has the last word. */
export const loadAllowance = cache(async (): Promise<Allowance> => {
  if (!programFlag("STUDIGO_FAMILY_PLAN")) return { ...UNKNOWN, known: true };
  try {
    const { data, error } = await (await createServerSupabaseClient()).rpc("class_allowance");
    return error ? UNKNOWN : readAllowance(data);
  } catch {
    return UNKNOWN;
  }
});

/** Null until a price is set up. "unreachable" when there is one but Stripe did not answer. Neither shows a buy button. */
export async function loadOffer(): Promise<Offer | "unreachable" | null> {
  const price = process.env.STRIPE_FAMILY_PRICE_ID;
  if (!stripeKey() || !price) return null;
  try { return offerFrom(await stripe(`prices/${encodeURIComponent(price)}`)); } catch { return "unreachable"; }
}

async function lastWebPlan(ownerId: string): Promise<{ customer: string; seenAt: string } | null> {
  const { data, error } = await createServiceSupabaseClient().from("family_memberships")
    .select("customer_ref, seen_at").eq("owner_id", ownerId).eq("source", "web").not("customer_ref", "is", null).order("seen_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("could not read the membership");
  return data ? { customer: data.customer_ref as string, seenAt: data.seen_at as string } : null;
}

const pageUrl = (value: unknown): string => {
  const url = (value as { url?: unknown } | null)?.url;
  if (typeof url !== "string" || !/^https?:\/\//.test(url)) throw new PaymentServiceError("no page to open");
  return url;
};

/** A plan this family already pays for, that a lost notice kept from being saved. */
async function findUnsavedPlan(ownerId: string, customer: string): Promise<boolean> {
  const seenAt = new Date(), list = await stripe(`subscriptions?customer=${encodeURIComponent(customer)}&status=all&limit=20`) as { data?: unknown };
  let live = false;
  for (const item of Array.isArray(list.data) ? list.data : []) {
    const membership = fromStripe(item);
    if (membership?.ownerId !== ownerId || membership.state === "ended") continue;
    live = true;
    await save("web", `found:${membership.subscriptionRef}:${seenAt.getTime()}`, membership, seenAt);
  }
  return live;
}

/** Stripe's own page takes the card. Studigo never sees it, and sends no name or email. */
export async function checkoutUrl(ownerId: string, origin: string): Promise<string> {
  const before = await lastWebPlan(ownerId), customer = before?.customer;
  if (customer && await findUnsavedPlan(ownerId, customer)) return portalUrl(ownerId, origin);
  const { error } = await createServiceSupabaseClient().rpc("hold_account_for_checkout", { p_owner_id: ownerId });
  if (error) throw new Error("the account could not be held");
  return pageUrl(await stripe("checkout/sessions", {
    mode: "subscription", "line_items[0][price]": process.env.STRIPE_FAMILY_PRICE_ID ?? "", "line_items[0][quantity]": "1",
    client_reference_id: ownerId, "subscription_data[metadata][owner_id]": ownerId, ...(customer ? { customer } : {}),
    success_url: `${origin}/app/grown-ups?plan={CHECKOUT_SESSION_ID}#membership`, cancel_url: `${origin}/app/grown-ups#membership`
  }, `${new Date().toISOString().slice(0, 10)} ${before?.seenAt ?? ""}`));
}

export async function portalUrl(ownerId: string, origin: string): Promise<string> {
  const customer = (await lastWebPlan(ownerId))?.customer;
  if (!customer) throw new PaymentServiceError("no web purchase");
  return pageUrl(await stripe("billing_portal/sessions", { customer, return_url: `${origin}/app/grown-ups#membership` }));
}

/** Back from paying. The notice may still be on its way, so the page asks for itself. Null when this is not a payment of theirs. */
export async function settleCheckout(sessionId: string, ownerId: string): Promise<"paid" | "waiting" | null> {
  if (!/^cs_[A-Za-z0-9_]{1,200}$/.test(sessionId) || !stripeKey()) return null;
  try {
    const session = await stripe(`checkout/sessions/${sessionId}`) as { client_reference_id?: unknown; subscription?: unknown };
    if (session.client_reference_id !== ownerId) return null;
    if (typeof session.subscription === "string") await refreshStripe(session.subscription, `return:${sessionId}`);
    return "paid";
  } catch {
    return "waiting";
  }
}
