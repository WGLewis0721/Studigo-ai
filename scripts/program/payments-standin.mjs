// Plays the two payment services for the family plan's test run. No real service is contacted and no money exists.
// It answers the handful of requests Studigo makes, remembers them, and lets the test change what is true.
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';

export async function paymentsStandin(port = 4020) {
  const seen = [], sessions = new Map(), subscriptions = new Map(), subscribers = new Map(), answered = new Map(), is = { down: false };
  const month = () => Math.floor(Date.now() / 1000) + 30 * 86_400;
  let made = 0;

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, `http://127.0.0.1:${port}`), body = [];
    for await (const chunk of request) body.push(chunk);
    const form = Object.fromEntries(new URLSearchParams(Buffer.concat(body).toString()));
    const send = (status, value) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(value)); };
    const page = (html) => { response.writeHead(200, { 'Content-Type': 'text/html' }); response.end(`<!doctype html><title>Stand-in payment page</title><h1>Stand-in payment page</h1>${html}`); };
    if (url.pathname.startsWith('/v1/')) seen.push({ method: request.method, path: url.pathname, form, key: request.headers.authorization, once: request.headers['idempotency-key'] });
    if (is.down && url.pathname.startsWith('/v1/')) return send(503, {});
    const [, , kind, id, more] = url.pathname.split('/');

    if (kind === 'prices') return send(200, { id, active: true, unit_amount: 100, currency: 'usd', recurring: { interval: 'month', interval_count: 1 } });
    if (kind === 'checkout' && request.method === 'POST') {
      // Like Stripe: the same request with the same key gets the first answer again.
      const once = request.headers['idempotency-key'];
      if (once && answered.has(once)) return send(200, answered.get(once));
      const session = `cs_test_${++made}`;
      if (once) answered.set(once, { id: session, url: `http://127.0.0.1:${port}/pay/${session}` });
      sessions.set(session, { id: session, client_reference_id: form.client_reference_id, subscription: null, form });
      return send(200, { id: session, url: `http://127.0.0.1:${port}/pay/${session}` });
    }
    if (kind === 'checkout') return sessions.has(more) ? send(200, sessions.get(more)) : send(404, {});
    if (kind === 'billing_portal') return send(200, { url: `http://127.0.0.1:${port}/portal/${form.customer}` });
    if (kind === 'subscriptions' && !id) return send(200, { data: [...subscriptions.values()].filter((item) => item.customer === url.searchParams.get('customer')) });
    if (kind === 'subscriptions') return subscriptions.has(id) ? send(200, subscriptions.get(id)) : send(404, {});
    if (kind === 'subscribers') return send(200, { subscriber: subscribers.get(id) ?? { entitlements: {}, subscriptions: {} } });
    if (url.pathname.startsWith('/portal/')) return page(`<p>Customer ${kind ?? ''}${url.pathname.split('/')[2]}</p>`);
    if (url.pathname.startsWith('/pay/')) return page(`<form action="/paid/${url.pathname.split('/')[2]}"><button>Pay the stand-in</button></form>`);
    if (url.pathname.startsWith('/paid/')) {
      const session = sessions.get(url.pathname.split('/')[2]), subscription = `sub_test_${session.id}`;
      session.subscription = subscription;
      subscriptions.set(subscription, { id: subscription, customer: 'cus_test_1', status: 'active', cancel_at_period_end: false, cancel_at: null, metadata: { owner_id: session.form['subscription_data[metadata][owner_id]'] }, items: { data: [{ current_period_end: month() }] } });
      response.writeHead(303, { Location: session.form.success_url.replace('{CHECKOUT_SESSION_ID}', session.id) });
      return response.end();
    }
    return send(404, {});
  });
  await new Promise((done) => server.listen(port, '127.0.0.1', done));

  /** Sends Studigo a signed notice, the way each service does. */
  async function notice(url, header, secret, event, { signedWith = secret, at = Math.floor(Date.now() / 1000) } = {}) {
    const raw = JSON.stringify(event), signature = createHmac('sha256', signedWith).update(`${at}.${raw}`).digest('hex');
    const response = await fetch(url, { method: 'POST', body: raw, headers: { 'Content-Type': 'application/json', [header]: `t=${at},v1=${signature}` } });
    return { status: response.status, ...(await response.json().catch(() => ({}))) };
  }
  return { is, seen, sessions, subscriptions, subscribers, notice, close: () => new Promise((done) => server.close(done)) };
}
