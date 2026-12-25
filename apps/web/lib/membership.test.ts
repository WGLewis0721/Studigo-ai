import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { appleSubjects, fromRevenueCat, fromStripe, offerFrom, planCard, readAllowance, stripeSubject, UNKNOWN, type Allowance } from "./membership";
import { signatureOk } from "./notice-signature";

const OWNER = "7f2b1c1e-0d57-4f0c-9a55-0d6f3c1b2a11", OTHER = "8f2b1c1e-0d57-4f0c-9a55-0d6f3c1b2a12";
const NOW = Date.parse("2027-01-10T12:00:00Z"), seconds = (iso: string) => Date.parse(iso) / 1000;
const SECRET = "a test secret, not a real one";
const sign = (raw: string, at: number, secret = SECRET) => `t=${at},v1=${createHmac("sha256", secret).update(`${at}.${raw}`).digest("hex")}`;

test("a notice is only believed when its signature matches the exact bytes and is recent", () => {
  const raw = '{"id":"evt_1"}', at = NOW / 1000, good = sign(raw, at);
  assert.ok(signatureOk(good, raw, SECRET, at));
  assert.ok(signatureOk(`${good},v0=aa,secret=x`, raw, SECRET, at + 299));
  assert.ok(signatureOk(`t=${at},v1=${"0".repeat(64)},${good.split(",")[1]}`, raw, SECRET, at), "either signature while a secret is being changed");
  for (const [header, body, secret, when] of [
    [good, '{"id":"evt_2"}', SECRET, at], [good, raw, "another", at], [good, raw, "", at], [good, raw, SECRET, at + 301], [good, raw, SECRET, at - 301],
    [null, raw, SECRET, at], ["", raw, SECRET, at], ["t=,v1=", raw, SECRET, at], [`t=${at}`, raw, SECRET, at], [`t=${at},v1=zz`, raw, SECRET, at],
    [good.replace("v1=", "v0="), raw, SECRET, at], [good.replace(`t=${at}`, `t=${at + 1}`), raw, SECRET, at]
  ] as [string | null, string, string, number][]) assert.equal(signatureOk(header, body, secret, when), false, String(header));
});

test("a notice only says which subscription to look at", () => {
  assert.equal(stripeSubject({ type: "customer.subscription.updated", data: { object: { id: "sub_1", status: "active" } } }), "sub_1");
  assert.equal(stripeSubject({ type: "checkout.session.completed", data: { object: { id: "cs_1", subscription: "sub_2" } } }), "sub_2");
  for (const odd of [null, {}, { type: "invoice.paid", data: { object: { id: "in_1" } } }, { type: "customer.subscription.updated" }]) assert.equal(stripeSubject(odd), null);
  assert.deepEqual(appleSubjects({ event: { type: "RENEWAL", app_user_id: OWNER } }), [OWNER]);
  assert.deepEqual(appleSubjects({ event: { type: "TRANSFER", transferred_from: ["$RCAnonymousID:1", OWNER], transferred_to: [OTHER] } }), [OWNER, OTHER]);
  assert.deepEqual(appleSubjects({ event: { type: "TEST", app_user_id: "someone" } }), []);
});

test("Stripe's status becomes one of three plain states", () => {
  const sub = (over: object) => ({ id: "sub_1", customer: "cus_1", status: "active", cancel_at_period_end: false, cancel_at: null, metadata: { owner_id: OWNER }, items: { data: [{ current_period_end: seconds("2027-02-10T00:00:00Z") }] }, ...over });
  assert.deepEqual(fromStripe(sub({})), { subscriptionRef: "sub_1", ownerId: OWNER, customerRef: "cus_1", state: "active", renews: true, endsAt: "2027-02-10T00:00:00.000Z" });
  for (const [status, state] of [["trialing", "active"], ["past_due", "grace"], ["canceled", "ended"], ["unpaid", "ended"], ["paused", "ended"], ["incomplete", "ended"], ["incomplete_expired", "ended"], ["something_new", "ended"]] as const)
    assert.equal(fromStripe(sub({ status }))!.state, state, status);
  assert.equal(fromStripe(sub({ cancel_at_period_end: true }))!.renews, false);
  assert.equal(fromStripe(sub({ cancel_at: seconds("2027-01-20T00:00:00Z") }))!.endsAt, "2027-01-20T00:00:00.000Z");
  assert.equal(fromStripe(sub({ metadata: {} })), null);
  assert.equal(fromStripe(sub({ metadata: { owner_id: "not-an-id" } })), null);
});

test("Apple's answer is read from the entitlement, not from the notice", () => {
  const body = (grant: object | null, purchase: object = {}) => ({ subscriber: { entitlements: grant ? { family: { product_identifier: "family_monthly", grace_period_expires_date: null, ...grant } } : {}, subscriptions: { family_monthly: { unsubscribe_detected_at: null, refunded_at: null, ...purchase } } } });
  const read = (grant: object | null, purchase?: object) => fromRevenueCat(body(grant, purchase), OWNER, "family", NOW)!;
  const later = "2027-02-10T00:00:00Z", past = "2027-01-09T00:00:00Z";
  assert.deepEqual(read({ expires_date: later }), { subscriptionRef: OWNER, ownerId: OWNER, customerRef: null, state: "active", renews: true, endsAt: later });
  assert.equal(read({ expires_date: later }, { unsubscribe_detected_at: past }).renews, false);
  assert.deepEqual([read({ expires_date: past, grace_period_expires_date: later }).state, read({ expires_date: past, grace_period_expires_date: later }).endsAt], ["grace", later]);
  assert.equal(read({ expires_date: past }).state, "ended");
  assert.equal(read({ expires_date: later }, { refunded_at: past }).state, "ended");
  assert.equal(read(null).state, "ended");
  assert.equal(fromRevenueCat({}, "someone", "family", NOW), null);
});

test("the price on the page is the price Stripe charges, or there is none", () => {
  assert.deepEqual(offerFrom({ active: true, unit_amount: 100, currency: "usd", recurring: { interval: "month", interval_count: 1 } }), { price: "$1.00 a month", renewal: "every month" });
  assert.equal(offerFrom({ active: true, unit_amount: 100, currency: "jpy", recurring: { interval: "year", interval_count: 1 } })!.price, "¥100 a year");
  assert.equal(offerFrom({ active: true, unit_amount: 300, currency: "usd", recurring: { interval: "month", interval_count: 3 } })!.price, "$3.00 every 3 months");
  for (const odd of [null, {}, { active: false, unit_amount: 100, currency: "usd", recurring: { interval: "month" } }, { active: true, unit_amount: 100, currency: "usd" }]) assert.equal(offerFrom(odd), null);
});

test("an answer that cannot be read locks nothing", () => {
  assert.deepEqual(readAllowance(null), UNKNOWN);
  assert.deepEqual(readAllowance({ canAdd: "no" }), UNKNOWN);
  assert.equal(UNKNOWN.canAdd, true);
  assert.equal(readAllowance({ enforced: true, plan: false, used: 1, free: 1, canAdd: false }).canAdd, false);
});

test("a parent always hears that nothing is taken away, and never hears pressure", () => {
  const with_ = (over: Partial<Allowance>): Allowance => ({ ...UNKNOWN, known: true, enforced: true, canAdd: false, used: 1, ...over });
  const cards = {
    free: planCard(with_({}))!, fresh: planCard(with_({ used: 0, canAdd: true }))!, ended: planCard(with_({ state: "ended", source: "web" }))!,
    on: planCard(with_({ plan: true, state: "active", source: "web", renews: true, endsAt: "2027-02-10T00:00:00Z" }))!,
    leaving: planCard(with_({ plan: true, state: "active", source: "apple", endsAt: "2027-02-10T00:00:00Z" }))!,
    grace: planCard(with_({ plan: true, state: "grace", source: "web" }))!, unknown: planCard(UNKNOWN)!
  };
  assert.equal(planCard({ ...UNKNOWN, known: true }), null);
  assert.deepEqual([cards.free.action, cards.ended.action, cards.on.action, cards.leaving.action, cards.grace.action, cards.unknown.action], ["buy", "buy", "manage", "apple", "manage", null]);
  assert.match(cards.on.lines.join(" "), /renews on February 10, 2027/);
  for (const card of [cards.free, cards.ended, cards.leaving]) assert.match(card.lines.join(" "), /stays open/);
  for (const card of Object.values(cards)) assert.doesNotMatch(`${card.title} ${card.lines.join(" ")}`, /hurry|only today|limited time|lose|last chance|upgrade now|don't miss|—|!/i);
});
