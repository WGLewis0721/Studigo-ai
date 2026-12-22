// Local evidence stack helper for the program run (docs/program/PROGRAM_STATUS.md).
//
//   node scripts/program/local-stack.mjs migrate  apply supabase/migrations in file-name order
//   node scripts/program/local-stack.mjs env      write apps/web/.env.local for the running local Supabase
//   node scripts/program/local-stack.mjs seed     create the local test students
//
// All commands refuse any Supabase URL that is not on this machine, so they
// cannot touch the hosted project even if run with production variables set.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const envFile = root + 'apps/web/.env.local';
const accountsFile = root + '.program-local/test-accounts.json';
const students = ['student.one@studigo.test', 'student.two@studigo.test'];
const dbContainer = 'supabase_db_studigo-local';

function assertLocal(url) {
  const host = new URL(url).hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error(`Refusing to run against ${host}: this helper only works with local Supabase.`);
  }
}

function supabaseStatus() {
  const out = execFileSync('supabase', ['status', '-o', 'env'], { cwd: root, encoding: 'utf8', shell: true });
  const values = Object.fromEntries(
    [...out.matchAll(/^([A-Z_]+)="?([^"\r\n]*)"?$/gm)].map((match) => [match[1], match[2]])
  );
  if (!values.API_URL || !values.ANON_KEY || !values.SERVICE_ROLE_KEY) {
    throw new Error('Local Supabase is not running. Start it with `supabase start`.');
  }
  assertLocal(values.API_URL);
  return values;
}

function psql(sql, extra = []) {
  return execFileSync(
    'docker',
    ['exec', '-i', '-e', 'PGPASSWORD=postgres', dbContainer, 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-At', ...extra],
    { input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
}

function migrate() {
  supabaseStatus();
  psql(
    'create schema if not exists program_local; create table if not exists program_local.applied_migrations (file text primary key, applied_at timestamptz not null default now());'
  );
  const applied = new Set(psql('select file from program_local.applied_migrations;').split(/\r?\n/).filter(Boolean));
  const directory = root + 'supabase/migrations/';
  let count = 0;
  for (const file of readdirSync(directory).filter((name) => name.endsWith('.sql')).sort()) {
    if (applied.has(file)) continue;
    psql(readFileSync(directory + file, 'utf8'), ['--single-transaction']);
    psql(`insert into program_local.applied_migrations (file) values ('${file.replaceAll("'", "''")}');`);
    console.log(`Applied ${file}`);
    count += 1;
  }
  console.log(count === 0 ? 'Local database is up to date.' : `Applied ${count} migration files.`);
}

function writeEnv() {
  const status = supabaseStatus();
  const gatewayToken = process.env.PROGRAM_GATEWAY_TOKEN ?? '';
  const lines = [
    '# Written by scripts/program/local-stack.mjs. Local Supabase only. Never commit.',
    'NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000',
    `NEXT_PUBLIC_SUPABASE_URL=${status.API_URL}`,
    `NEXT_PUBLIC_SUPABASE_ANON_KEY=${status.ANON_KEY}`,
    `SUPABASE_SERVICE_ROLE_KEY=${status.SERVICE_ROLE_KEY}`,
    `AI_GATEWAY_API_KEY=${gatewayToken}`,
    'OPENAI_CHAT_MODEL=gpt-4.1-mini',
    'OPENAI_EMBEDDING_MODEL=text-embedding-3-small',
    ''
  ];
  writeFileSync(envFile, lines.join('\n'));
  console.log(`Wrote ${envFile} for ${status.API_URL}${gatewayToken ? '' : ' (no model token: set PROGRAM_GATEWAY_TOKEN)'}`);
}

async function seed() {
  const status = supabaseStatus();
  const saved = existsSync(accountsFile) ? JSON.parse(readFileSync(accountsFile, 'utf8')) : {};
  const headers = {
    apikey: status.SERVICE_ROLE_KEY,
    Authorization: `Bearer ${status.SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json'
  };
  for (const email of students) {
    const password = saved[email] ?? randomBytes(18).toString('base64url');
    const response = await fetch(`${status.API_URL}/auth/v1/admin/users`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ email, password, email_confirm: true })
    });
    if (response.ok) {
      saved[email] = password;
      console.log(`Created ${email}`);
    } else if (response.status === 422 && saved[email]) {
      console.log(`${email} already exists`);
    } else {
      throw new Error(`Could not create ${email}: ${response.status} ${await response.text()}`);
    }
  }
  mkdirSync(root + '.program-local', { recursive: true });
  writeFileSync(accountsFile, JSON.stringify(saved, null, 2));
  console.log(`Test account passwords are in ${accountsFile} (untracked).`);
}

const command = process.argv[2];
if (command === 'migrate') migrate();
else if (command === 'env') writeEnv();
else if (command === 'seed') await seed();
else {
  console.error('Usage: node scripts/program/local-stack.mjs <migrate|env|seed>');
  process.exitCode = 1;
}
