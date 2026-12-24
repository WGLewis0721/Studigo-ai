// Runs the family plan in the real app: a child reaches the free limit, a parent buys the plan, a payment fails,
// the plan ends, and nothing the child already has is ever locked. Then it tries to get the plan without paying.
//
// Needs: local Supabase with migrations and seeded students (local-stack.mjs), the model stand-in with
// STANDIN_SCRIPT=fixtures/math/scripted-practice.json, and two servers on the same database: BEFORE_URL with
// STUDIGO_FAMILY_PLAN=0 and AFTER_URL with it on and in the game view. This script plays both payment services.
//
//   node scripts/program/slice-e-family-plan-evidence.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { paymentsStandin } from './payments-standin.mjs';
import { studentRun } from './student-run.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const beforeUrl = process.env.BEFORE_URL ?? 'http://127.0.0.1:3000';
const afterUrl = process.env.AFTER_URL ?? 'http://127.0.0.1:3001';
const EVERY = [[320, 640], [820, 1180], [1440, 900], [390, 844]];
const NUMBERS = { three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const pay = await paymentsStandin();
const stripeSecret = process.env.STRIPE_WEBHOOK_SECRET, appleSecret = process.env.REVENUECAT_WEBHOOK_SECRET;
const env = Object.fromEntries((await readFile(root + 'apps/web/.env.local', 'utf8')).split(/\r?\n/).filter((line) => /^[A-Z]/.test(line)).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
const api = env.NEXT_PUBLIC_SUPABASE_URL, anon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

await studentRun({
  folder: 'slice-e-family-plan',
  provenance: 'Real app, local Supabase, a synthetic worksheet and study guide, seeded test student. No payment service was contacted: scripts/program/payments-standin.mjs plays Stripe and RevenueCat, and its one-dollar price is made up for the test.'
}, async ({ page, report, check, service, change, shots, upload, signIn, openMaterials, pageErrors }) => {
  const stripeNotice = (event, options) => pay.notice(`${afterUrl}/api/webhooks/stripe`, 'stripe-signature', stripeSecret, event, options);
  const appleNotice = (event, options) => pay.notice(`${afterUrl}/api/webhooks/revenuecat`, 'x-revenuecat-webhook-signature', appleSecret, { event }, options);
  const about = (id, type = 'customer.subscription.updated', object = {}) => ({ id: `evt_${Math.random().toString(36).slice(2)}`, type, data: { object: { id, ...object } } });
  const memberships = () => service('family_memberships?select=source,state,renews,ends_at,owner_id&order=source');
  const openDoor = async () => {
    await page.locator('.guDoorLabel').filter({ hasText: 'times' }).waitFor();
    const [, left, right] = (await page.locator('.guDoorLabel').innerText()).match(/: (\w+) times (\w+)/);
    await page.locator('#grown-ups-answer').fill(String(NUMBERS[left] * NUMBERS[right]));
    await page.locator('#grown-ups-answer').press('Enter');
    await page.locator('.guPage').waitFor();
  };
  const plan = async () => {
    // The same address with the same #part does not load again, so leave it first.
    await page.goto('about:blank');
    await page.goto(`${afterUrl}/app/grown-ups#membership`, { waitUntil: 'networkidle' });
    await page.locator('.guPage').waitFor();
    return page.locator('.guMember').count().then((count) => (count ? page.locator('.guMember').innerText() : null));
  };
  const makeClass = async (name) => {
    await page.goto(`${afterUrl}/app/new`, { waitUntil: 'networkidle' });
    await page.locator('.pFirstField').fill(name);
    await page.locator('.pFirstCard .pKey[data-size="big"]').click();
    await page.waitForURL(/\/app\/rooms\/[0-9a-f-]{36}/, { timeout: 60_000 });
    return page.url().match(/rooms\/([0-9a-f-]{36})/)[1];
  };

  // --- Switched off, nothing changes ----------------------------------------------------------------
  const algebra = await signIn(beforeUrl, { title: 'Algebra' });
  await upload('synthetic-linear-equations-worksheet.pdf', 'worksheet');
  const [{ owner_id: owner }] = await service(`study_rooms?id=eq.${algebra}&select=owner_id`);
  await page.goto(`${afterUrl}/app/new`, { waitUntil: 'networkidle' });
  await page.locator('.pFirstField').waitFor();
  check('Until the limit is switched on, a second class is just a class', () => assert.ok(true));
  await page.goto(`${afterUrl}/app/grown-ups`, { waitUntil: 'networkidle' });
  await openDoor();
  report.beforeLimit = await page.locator('.guMember').count();
  check('Until the limit is switched on, a parent sees no plan', () => assert.equal(report.beforeLimit, 0));
  await change('membership_settings?id=eq.true', { enforced: true });

  // --- The child reaches the limit -------------------------------------------------------------------
  await page.goto(`${afterUrl}/app/new`, { waitUntil: 'networkidle' });
  await page.locator('.pFullTitle').waitFor();
  report.child = await page.locator('main').innerText();
  check('A child sees no price, no plan and nothing to buy', () => assert.doesNotMatch(report.child, /\$|price|plan|buy|pay|subscri|upgrade|free/i, report.child));
  await shots('child-asks', EVERY, { here: true });

  // --- The parent buys it -----------------------------------------------------------------------------
  await page.evaluate(() => sessionStorage.clear());
  await page.getByRole('link', { name: "I'm the grown-up" }).click();
  await openDoor();
  await page.locator('.guMember').waitFor();
  report.free = await page.locator('.guMember').innerText();
  check('The price is the one the payment service gave, with how it renews and how to stop', () => assert.match(report.free, /\$1\.00 a month[\s\S]*renews every month until you stop it/));
  await page.waitForTimeout(400);
  report.landed = await page.locator('.guMember').evaluate((node) => Math.round(node.getBoundingClientRect().top));
  check('The parent lands on the plan, not at the top of the page', () => assert.ok(report.landed < 400, String(report.landed)));
  await shots('parent-free', EVERY, { here: true });
  pay.is.down = true;
  report.down = await plan();
  pay.is.down = false;
  check('When the payment service does not answer, the parent is told that, and nothing is offered', () => {
    assert.match(report.down, /could not reach the payment page/);
    assert.doesNotMatch(report.down, /not on sale|\$|Get the family plan/);
  });
  const buy = async () => {
    await plan();
    await page.getByRole('button', { name: 'Get the family plan' }).click();
    await page.waitForURL(/\/pay\//);
    return page.url();
  };
  const [firstPage, secondPage] = [await buy(), await buy()];
  check('Asking to buy twice opens the same payment, never a second one', () => assert.equal(secondPage, firstPage));
  const [held] = await service(`account_retention?user_id=eq.${owner}&select=expires_at`);
  check('The account cannot be deleted while its family is on the payment page', () => assert.ok(Date.parse(held.expires_at) > Date.now() + 2 * 86_400_000, held.expires_at));
  const asked = pay.seen.find((call) => call.method === 'POST' && call.path === '/v1/checkout/sessions');
  report.asked = asked.form;
  const [email] = Object.keys(JSON.parse(await readFile(root + '.program-local/test-accounts.json', 'utf8')));
  check('The payment service is told an account number, and no name, email or class', () => {
    assert.equal(asked.form.client_reference_id, owner);
    assert.ok(!JSON.stringify(asked.form).includes(email) && !/algebra|@/i.test(JSON.stringify(asked.form)));
  });
  await page.getByRole('button', { name: 'Pay the stand-in' }).click();
  await page.waitForURL(/grown-ups\?plan=cs_/);
  await page.locator('.guMember .guNote').waitFor();
  report.bought = await page.locator('.guMember').innerText();
  check('Back from paying, the plan is already on, before any notice has arrived', () => assert.match(report.bought, /Every class is open now[\s\S]*You have the family plan[\s\S]*It renews on/));
  await shots('parent-plan', EVERY, { here: true });
  report.clock = await service(`account_retention?user_id=eq.${owner}&select=user_id`);
  check('A family that pays is off the beta deletion clock', () => assert.deepEqual(report.clock, []));

  const science = await makeClass('Science');
  await openMaterials(beforeUrl, science);
  await upload('synthetic-linear-equations-study-guide.pdf', 'study_guide');
  report.classes = (await service(`study_rooms?owner_id=eq.${owner}&select=id`)).length;
  check('With the plan, a second class opens and takes a file', () => assert.equal(report.classes, 2));

  // --- Change or stop ----------------------------------------------------------------------------------
  await plan();
  await page.getByRole('button', { name: 'Change or stop the plan' }).click();
  await page.waitForURL(/\/portal\/cus_test_1/);
  check('Stopping the plan opens the payment service, for this family only', () => assert.match(page.url(), /cus_test_1$/));

  // --- What the payment service says later --------------------------------------------------------------
  const [subscription] = pay.subscriptions.keys(), now = pay.subscriptions.get(subscription);
  const becomes = async (values, type) => { Object.assign(now, values); return stripeNotice(about(subscription, type)); };
  report.notices = {};
  report.notices.grace = await becomes({ status: 'past_due' });
  report.grace = await plan();
  check('A failed payment warns the parent and locks nothing', () => assert.match(report.grace, /did not go through[\s\S]*Every class is still open/));
  await shots('parent-payment-failed', [[390, 844]], { here: true });
  await becomes({ status: 'active', cancel_at_period_end: true });
  report.leaving = await plan();
  check('A plan that was stopped says when it ends and what stays', () => assert.match(report.leaving, /will not renew[\s\S]*stays open/));
  report.notices.ended = await becomes({ status: 'canceled', ended_at: Math.floor(Date.now() / 1000) }, 'customer.subscription.deleted');
  report.ended = await plan();
  check('When the plan is over the parent is told plainly', () => assert.match(report.ended, /has ended[\s\S]*stays open/));
  for (const [name, room] of [['first', algebra], ['second', science]]) {
    const answer = await page.goto(`${afterUrl}/app/rooms/${room}`, { waitUntil: 'networkidle' });
    const text = await page.locator('main').innerText();
    check(`With the plan over, the ${name} class still opens`, () => { assert.equal(answer.status(), 200); assert.doesNotMatch(text, /needs a grown-up/); });
  }
  await openMaterials(beforeUrl, science);
  report.fileAfter = await upload('synthetic-linear-equations-worksheet.pdf', 'worksheet');
  check('With the plan over, a class they have still takes a new file', () => assert.notEqual(report.fileAfter, 'failed'));
  await page.goto(`${afterUrl}/app/new`, { waitUntil: 'networkidle' });
  await page.locator('.pFullTitle').waitFor();
  check('With the plan over, only another class asks for a grown-up', () => assert.ok(true));

  // --- A lost notice --------------------------------------------------------------------------------------
  Object.assign(now, { status: 'active', cancel_at_period_end: false });
  const paidBefore = pay.sessions.size;
  await plan();
  await page.getByRole('button', { name: 'Get the family plan' }).click();
  await page.waitForURL(/\/(pay|portal)\//);
  report.lost = { at: page.url(), plan: await plan() };
  check('A family that already pays is never charged again, even when the notice was lost', () => {
    assert.match(report.lost.at, /\/portal\//);
    assert.equal(pay.sessions.size, paidBefore);
    assert.match(report.lost.plan, /You have the family plan/);
  });
  await becomes({ status: 'canceled', ended_at: Math.floor(Date.now() / 1000) }, 'customer.subscription.deleted');

  // --- Getting it without paying -------------------------------------------------------------------------
  const lie = { status: 'active', metadata: { owner_id: owner }, items: { data: [{ current_period_end: 4_000_000_000 }] } };
  const none = async () => assert.ok((await memberships()).every((row) => row.state === 'ended'), JSON.stringify(await memberships()));
  const tries = report.tries = {
    unsigned: await stripeNotice(about(subscription, undefined, lie), { signedWith: 'a guess' }),
    old: await stripeNotice(about(subscription, undefined, lie), { at: Math.floor(Date.now() / 1000) - 3_600 }),
    signedButUntrue: await stripeNotice(about(subscription, undefined, lie)),
    appleUnsigned: await appleNotice({ id: 'x', type: 'RENEWAL', app_user_id: owner }, { signedWith: 'a guess' })
  };
  check('A notice with a wrong or old signature is refused', () => assert.deepEqual([tries.unsigned.status, tries.old.status, tries.appleUnsigned.status], [400, 400, 400]));
  const afterLies = await memberships();
  check('What a notice claims is never believed: the service is asked, and it says the plan is over', () => assert.ok(tries.signedButUntrue.status === 200 && afterLies.every((row) => row.state === 'ended'), JSON.stringify(afterLies)));
  pay.sessions.set('cs_test_other', { id: 'cs_test_other', client_reference_id: '00000000-0000-4000-8000-00000000abcd', subscription });
  await page.goto(`${afterUrl}/app/grown-ups?plan=cs_test_other#membership`, { waitUntil: 'networkidle' });
  report.other = await page.locator('.guMember').innerText();
  check("Another family's receipt gives nothing, and says nothing", () => { assert.match(report.other, /has ended/); assert.doesNotMatch(report.other, /confirmed|Thank you/); });

  const [[mail, password]] = Object.entries(JSON.parse(await readFile(root + '.program-local/test-accounts.json', 'utf8')));
  const signedIn = await (await fetch(`${api}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: anon, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: mail, password }) })).json();
  assert.ok(signedIn.access_token, 'the test student could not sign in to the database directly');
  const direct = async (path, body, method = 'POST') => (await fetch(`${api}/rest/v1/${path}`, { method, headers: { apikey: anon, Authorization: `Bearer ${signedIn.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, ...(body ? { body: JSON.stringify(body) } : {}) })).status;
  report.direct = {
    room: await direct('study_rooms', { owner_id: owner, title: 'Around the app' }),
    settings: await direct('membership_settings?id=eq.true', { enforced: false }, 'PATCH'),
    member: await direct('family_memberships', { source: 'web', subscription_ref: 'x', owner_id: owner, state: 'active', seen_at: new Date().toISOString() }),
    grant: await direct('rpc/record_membership', { p_event_id: 'x', p_source: 'web', p_subscription_ref: 'x', p_owner_id: owner, p_customer_ref: null, p_state: 'active', p_renews: true, p_ends_at: null, p_seen_at: new Date().toISOString() }),
    read: await direct('family_memberships?select=*', null, 'GET')
  };
  check('Going around the app, straight to the database, gives nothing either', () => assert.ok(Object.values(report.direct).every((status) => status >= 400), JSON.stringify(report.direct)));

  // --- Bought on an iPhone ---------------------------------------------------------------------------------
  const later = new Date(Date.now() + 30 * 86_400_000).toISOString();
  pay.subscribers.set(owner, { entitlements: { family: { product_identifier: 'family_monthly', expires_date: later, grace_period_expires_date: null } }, subscriptions: { family_monthly: { unsubscribe_detected_at: null, refunded_at: null } } });
  const first = { id: 'rc_1', type: 'INITIAL_PURCHASE', app_user_id: owner };
  report.apple = [await appleNotice(first), await appleNotice(first)];
  report.applePlan = await plan();
  check('A plan bought from Apple works here too, and says where to change it', () => assert.match(report.applePlan, /You have the family plan[\s\S]*Settings on your iPhone or iPad/));
  report.rows = (await memberships()).map(({ source, state }) => `${source}:${state}`);
  check('Being told twice changes nothing', () => assert.deepEqual(report.rows, ['apple:active', 'web:ended']));
  pay.subscribers.get(owner).subscriptions.family_monthly.refunded_at = new Date().toISOString();
  await appleNotice({ id: 'rc_2', type: 'CANCELLATION', app_user_id: owner });
  await none().then(() => check('A refund ends it', () => assert.ok(true)), (error) => check('A refund ends it', () => { throw error; }));

  check('No page errors', () => assert.deepEqual(pageErrors, []));
});
await pay.close();
