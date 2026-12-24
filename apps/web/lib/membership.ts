/** The family plan's rules. One class is free with everything in it, and the plan opens every class. Pure: no network, no database. */

export type MembershipState = "active" | "grace" | "ended";
export type MembershipSource = "web" | "apple";
export type Allowance = {
  /** False when it could not be read. Nothing is shown as locked then; the database still has the last word. */
  known: boolean;
  enforced: boolean;
  plan: boolean;
  used: number;
  free: number;
  canAdd: boolean;
  source: MembershipSource | null;
  state: MembershipState | null;
  renews: boolean;
  endsAt: string | null;
};
export type Membership = { subscriptionRef: string; ownerId: string; customerRef: string | null; state: MembershipState; renews: boolean; endsAt: string | null };
export type Offer = { price: string; renewal: string };

export const UNKNOWN: Allowance = { known: false, enforced: false, plan: false, used: 0, free: 1, canAdd: true, source: null, state: null, renews: false, endsAt: null };
export const CLASS_LIMIT = "class_limit";
export const CLASS_LIMIT_WORDS = "Your free class is in use. A grown-up can open more from the grown-up area. Everything you have stays yours.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isOwner = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});
const text = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const fromSeconds = (value: unknown): string | null => (typeof value === "number" && value > 0 ? new Date(value * 1000).toISOString() : null);

export const isClassLimit = (error: { message?: string } | null | undefined) => error?.message === CLASS_LIMIT;

export function readAllowance(value: unknown): Allowance {
  const said = record(value);
  if (typeof said.canAdd !== "boolean" || typeof said.plan !== "boolean") return UNKNOWN;
  return {
    known: true, enforced: said.enforced === true, plan: said.plan, canAdd: said.canAdd,
    used: Number(said.used) || 0, free: Number(said.free) || 1,
    source: said.source === "web" || said.source === "apple" ? said.source : null,
    state: said.state === "active" || said.state === "grace" || said.state === "ended" ? said.state : null,
    renews: said.renews === true, endsAt: text(said.endsAt)
  };
}

/** Which subscription a Stripe notice is about. The notice only says "look again": its own contents are never saved. */
export function stripeSubject(event: unknown): string | null {
  const { type, data } = record(event), object = record(record(data).object);
  if (typeof type !== "string") return null;
  if (type.startsWith("customer.subscription.")) return text(object.id);
  if (type === "checkout.session.completed") return text(object.subscription) ?? text(record(object.subscription).id);
  return null;
}

/** Which families a RevenueCat notice is about. A transfer is about both ends of it. */
export function appleSubjects(body: unknown): string[] {
  const event = record(record(body).event);
  const lists = [event.transferred_from, event.transferred_to].flatMap((list) => (Array.isArray(list) ? list : []));
  return [...new Set([event.app_user_id, ...lists].filter(isOwner))];
}

const STRIPE_STATE: Record<string, MembershipState> = { active: "active", trialing: "active", past_due: "grace" };

/** What Stripe says about a subscription right now. */
export function fromStripe(subscription: unknown): Membership | null {
  const said = record(subscription), ownerId = record(said.metadata).owner_id, ref = text(said.id);
  if (!ref || !isOwner(ownerId)) return null;
  const state = STRIPE_STATE[String(said.status)] ?? "ended";
  const items = record(said.items).data, periods = (Array.isArray(items) ? items : []).map((item) => Number(record(item).current_period_end) || 0);
  const periodEnd = Math.max(0, ...periods) || said.current_period_end;
  return {
    subscriptionRef: ref, ownerId, customerRef: text(said.customer) ?? text(record(said.customer).id), state,
    renews: state !== "ended" && said.cancel_at_period_end !== true && !said.cancel_at,
    endsAt: state === "ended" ? fromSeconds(said.ended_at) ?? fromSeconds(periodEnd) : fromSeconds(said.cancel_at) ?? fromSeconds(periodEnd)
  };
}

/** What RevenueCat says about a family's Apple purchase right now. */
export function fromRevenueCat(body: unknown, ownerId: string, entitlement: string, now: number): Membership | null {
  if (!isOwner(ownerId)) return null;
  const subscriber = record(record(body).subscriber), grant = record(record(subscriber.entitlements)[entitlement]);
  const purchase = record(record(subscriber.subscriptions)[String(grant.product_identifier)]);
  const ends = text(grant.expires_date), graceEnds = text(grant.grace_period_expires_date);
  const base = { subscriptionRef: ownerId, ownerId, customerRef: null };
  const has = Boolean(text(grant.product_identifier)) && !purchase.refunded_at;
  if (has && (!ends || Date.parse(ends) > now)) return { ...base, state: "active", renews: Boolean(ends) && !purchase.unsubscribe_detected_at, endsAt: ends };
  if (has && graceEnds && Date.parse(graceEnds) > now) return { ...base, state: "grace", renews: false, endsAt: graceEnds };
  return { ...base, state: "ended", renews: false, endsAt: ends };
}

/** "$X.XX" and "every month", straight from the price Stripe will charge. There is no price in this code. */
export function offerFrom(price: unknown): Offer | null {
  const said = record(price), every = record(said.recurring), interval = text(every.interval), currency = text(said.currency);
  if (said.active !== true || typeof said.unit_amount !== "number" || !interval || !currency) return null;
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency });
  const digits = money.resolvedOptions().maximumFractionDigits ?? 2, count = Number(every.interval_count) || 1;
  return { price: `${money.format(said.unit_amount / 10 ** digits)} ${count === 1 ? `a ${interval}` : `every ${count} ${interval}s`}`, renewal: count === 1 ? `every ${interval}` : `every ${count} ${interval}s` };
}

export type PlanCard = { title: string; lines: string[]; action: "buy" | "manage" | "apple" | null; warn?: true };
const STAYS = "Every class your child has stays open. You only need the plan to add another.";
const day = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

/** What a parent is told. Null when there is nothing to say, because nothing is limited. */
export function planCard(allowance: Allowance): PlanCard | null {
  const { known, enforced, plan, state, source, renews, endsAt, used, free } = allowance;
  if (!known) return { title: "Your plan", lines: ["We could not check your plan just now. Nothing is locked. Try again in a moment."], action: null };
  const manage = source === "apple" ? "apple" : "manage";
  if (plan && state === "grace") return { title: "Your last payment did not go through", lines: ["Every class is still open. Update how you pay to keep the plan."], action: manage, warn: true };
  if (plan && renews) return { title: "You have the family plan", lines: ["Every class is open.", ...(endsAt ? [`It renews on ${day(endsAt)}.`] : [])], action: manage };
  if (plan) return { title: "You have the family plan", lines: endsAt ? [`It ends on ${day(endsAt)} and will not renew.`, STAYS] : ["Every class is open."], action: manage };
  if (!enforced) return null;
  if (state) return { title: "Your family plan has ended", lines: [STAYS], action: "buy" };
  return { title: "You are on the free plan", lines: [free === 1 ? "One class, with everything in it." : `${free} classes, with everything in them.`, ...(used >= free ? [STAYS] : [])], action: "buy" };
}
