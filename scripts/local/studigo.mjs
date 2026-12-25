// Runs the whole app on this computer: database, sign-in, files, the app, and pretend AI and payments.
// Nothing here can reach real students: every address is this computer.
//
//   node scripts/local/studigo.mjs        practice answers written by hand, for the sample files only
//   node scripts/local/studigo.mjs real   the real AI, after `vercel login` on this computer
//
// Started twice, it says where the running copy is. Started the other way, it stops that copy and takes over.
// Ctrl-C stops the app. The database keeps running in Docker, with everything saved.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const web = join(root, 'apps/web');
const real = process.argv.includes('real');
const say = (text) => console.log(`  ${text}`);
const run = (command, args, options = {}) => execFileSync(command, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const stop = (text) => { console.error(`\n  ${text}\n`); process.exit(1); };

const up = async (url) => (await fetch(url).catch(() => null))?.ok;
const APP = 'http://127.0.0.1:3000/login', mode = real ? 'real' : 'practice', note = join(root, '.program-local/running.json');
if (await up(APP)) {
  const running = existsSync(note) ? JSON.parse(readFileSync(note, 'utf8')) : null;
  if (!running) stop('Something is already running at http://localhost:3000. Stop it with Ctrl-C in its own tab, then run this again.');
  if (running.mode === mode) { console.log(`\n  Studigo is already running:  http://localhost:3000\n  To restart it, press Ctrl-C in the tab where it runs, then start it again.\n`); process.exit(0); }
  say(`Stopping the copy with ${running.mode === 'real' ? 'the real AI' : 'practice answers'}...`);
  for (const pid of running.pids) try { process.kill(pid); } catch { /* already gone */ }
  for (let tries = 0; tries < 20 && await up(APP); tries += 1) await wait(500);
}

const services = ['db', 'auth', 'rest', 'storage', 'kong'].map((name) => `supabase_${name}_studigo-local`);
try { run('docker', ['info'], { timeout: 15_000 }); } catch { stop('Docker is not running. Open Docker Desktop, wait until it says "Engine running", then run this again.'); }
say('Starting the database and sign-in...');
try { run('docker', ['start', ...services]); } catch {
  run('supabase', ['start', '-x', 'realtime,edge-runtime,imgproxy,supavisor,logflare,vector,studio,postgres-meta,mailpit', '--ignore-health-check'], { shell: true, timeout: 600_000 });
}
for (let tries = 0; !(await up('http://127.0.0.1:54321/auth/v1/health')); tries += 1) {
  if (tries > 90) stop('Sign-in did not start. Restart Docker Desktop and run this again.');
  await wait(1000);
}
const stack = (step) => run('node', ['scripts/program/local-stack.mjs', step]);
stack('migrate'); stack('env'); stack('seed');
run('docker', ['exec', '-e', 'PGPASSWORD=postgres', services[0], 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'postgres', '-qc', 'update public.membership_settings set enforced = true']);

if (!existsSync(join(web, '.next/BUILD_ID'))) stop('The built app is missing from apps/web/.next.');
const key = readFileSync(join(web, '.env.local'), 'utf8').match(/^NEXT_PUBLIC_SUPABASE_ANON_KEY=(.+)$/m)[1].trim();
const PLACE = 'local-key-goes-here';
const phone = join(root, 'apps/mobile/dist'), hasPhone = existsSync(join(phone, 'index.html'));
for (const file of [join(web, '.next'), ...(hasPhone ? [phone] : [])].flatMap((folder) => readdirSync(folder, { recursive: true, withFileTypes: true }))) {
  if (!file.isFile() || !/\.(js|json|html|rsc)$/.test(file.name)) continue;
  const path = join(file.parentPath, file.name), text = readFileSync(path, 'utf8');
  if (text.includes(PLACE)) writeFileSync(path, text.replaceAll(PLACE, key));
}

const env = {
  ...process.env, NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
  STRIPE_API_BASE: 'http://127.0.0.1:4020', STRIPE_SECRET_KEY: 'stand-in', STRIPE_FAMILY_PRICE_ID: 'stand-in-price', STRIPE_WEBHOOK_SECRET: 'stand-in-web',
  REVENUECAT_API_BASE: 'http://127.0.0.1:4020', REVENUECAT_SECRET_KEY: 'stand-in', REVENUECAT_WEBHOOK_SECRET: 'stand-in-apple'
};
if (real) {
  say('Getting the AI pass from Vercel. This can take a minute...');
  // The pulled file also holds settings for the live app. Only the short-lived AI pass is read, and the file is removed at once.
  const { orgId, projectId } = JSON.parse(readFileSync(join(root, '../../Studigo-ai/.vercel/project.json'), 'utf8'));
  const pulled = join(root, '.program-local/pulled.env');
  mkdirSync(join(root, '.program-local'), { recursive: true });
  let pass;
  try {
    run('vercel', ['env', 'pull', '.program-local/pulled.env', '--environment=development', '--yes'], { shell: true, timeout: 120_000, env: { ...process.env, NO_UPDATE_NOTIFIER: '1', VERCEL_ORG_ID: orgId, VERCEL_PROJECT_ID: projectId } });
    pass = readFileSync(pulled, 'utf8').match(/^VERCEL_OIDC_TOKEN="?([^"\r\n]+)/m)?.[1];
  } catch { /* said below */ } finally { rmSync(pulled, { force: true }); }
  if (!pass) stop('Could not get the AI pass. Run `vercel login`, then run this again.');
  env.AI_GATEWAY_API_KEY = pass;
  delete env.OPENAI_API_KEY;
} else {
  Object.assign(process.env, { STANDIN_SCRIPT: ['fixtures/learn/scripted-answers.json', 'fixtures/math/scripted-practice.json', 'scripts/local/sample-answers.json'].map((file) => join(root, file)).join(',') });
  await import('../program/model-standin.mjs');
  Object.assign(env, { OPENAI_API_KEY: 'local-stand-in', OPENAI_BASE_URL: 'http://127.0.0.1:4010/v1', STUDIGO_MIN_SIMILARITY: '0.2' });
}
// Pages are filed for searching by the AI that read them, and one AI cannot search the other's filing. Practice numbers are never negative.
const sql = (text) => run('docker', ['exec', '-i', '-e', 'PGPASSWORD=postgres', services[0], 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'postgres', '-qAt'], { input: text, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
const others = JSON.parse(sql(`select coalesce(json_agg(json_build_object('id', id, 'content', content)), '[]') from public.document_chunks where embedding is not null and (position(',-' in embedding::text) > 0 or left(embedding::text, 2) = '[-') is ${real ? 'false' : 'true'};`));
if (others.length) {
  say(`Filing ${others.length} saved ${others.length === 1 ? 'page' : 'pages'} again, so ${real ? 'the real AI' : 'the practice AI'} can search them...`);
  for (let at = 0; at < others.length; at += 64) {
    const batch = others.slice(at, at + 64);
    const answer = await fetch(real ? 'https://ai-gateway.vercel.sh/v1/embeddings' : 'http://127.0.0.1:4010/v1/embeddings', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${real ? env.AI_GATEWAY_API_KEY : 'local-stand-in'}` },
      body: JSON.stringify({ model: `${real ? 'openai/' : ''}text-embedding-3-small`, input: batch.map((page) => page.content), encoding_format: 'float' })
    }).catch(() => null);
    const filed = answer?.ok ? (await answer.json()).data : null;
    if (filed?.length !== batch.length) { say('That did not finish. Classes read by the other AI may come up empty. Start again to retry.'); break; }
    sql(batch.map((page, index) => `update public.document_chunks set embedding = '[${filed.find((item) => item.index === index).embedding.join(',')}]' where id = '${page.id}';`).join('\n'));
  }
}
const { paymentsStandin } = await import('../program/payments-standin.mjs');
await paymentsStandin();

const app = spawn(process.execPath, [join(web, 'node_modules/next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '-p', '3000'], { cwd: web, env, stdio: 'inherit' });
const phoneApp = hasPhone ? spawn(process.execPath, [join(root, 'apps/mobile/scripts/stand.mjs')], { stdio: 'inherit', env: { ...process.env, HOST: '127.0.0.1', PORT: '8099', STUDIGO_URL: 'http://127.0.0.1:3000', SUPABASE_URL: 'http://127.0.0.1:54321' } }) : null;
writeFileSync(note, JSON.stringify({ mode, pids: [app.pid, phoneApp?.pid, process.pid].filter(Boolean) }));
app.on('exit', (code) => { phoneApp?.kill(); rmSync(note, { force: true }); process.exit(code ?? 0); });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.kill());
for (let tries = 0; tries < 90 && !(await up('http://127.0.0.1:3000/login')); tries += 1) await wait(1000);
console.log(`
  Studigo is running:  http://localhost:3000
  The phone app:       ${hasPhone ? 'http://localhost:8099' : 'not in this copy'}
  Test accounts:       .program-local/test-accounts.json
  AI:                  ${real ? 'the real one, paid from your Vercel account. The pass lasts 12 hours, then start this again' : 'practice answers, for the sample files in fixtures/ only'}
  Payments:            pretend. No card, no money.
  To stop:             Ctrl-C
`);
