import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";

const SERVER = process.env.STUDIGO_TEST_POSTGRES_URL;
const DATABASE = SERVER?.replace(/\/[^/]*$/, "/studigo_family_plan");
function sql(query, url = DATABASE) {
  return new Promise((resolve, reject) => {
    const child = spawn("psql", ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", url, "-c", query], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.on("data", (part) => out += part);
    child.stderr.on("data", (part) => err += part);
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve(out.trim()) : reject(new Error(err || `psql failed: ${code}`)));
  });
}
const owner = "00000000-0000-4000-8000-000000000001";
const room = (n) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("two first files at the same moment cannot open two classes on the free plan", { skip: !SERVER }, async () => {
  await sql("create database studigo_family_plan", SERVER);
  await sql(`
    do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role'] loop
      if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I', r); end if; end loop; end $$;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create table public.study_rooms(id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id), title text);
    create table public.documents(id uuid primary key default gen_random_uuid(), room_id uuid not null references public.study_rooms(id), owner_id uuid not null,
      status text not null default 'uploaded', created_at timestamptz not null default now());
    create table public.quiz_attempts(id uuid primary key default gen_random_uuid(), room_id uuid not null);
    create table public.account_retention(user_id uuid primary key, expires_at timestamptz not null);
    insert into auth.users values('${owner}');
  `);
  await sql(await readFile(new URL("../supabase/migrations/20261224200000_family_membership.sql", import.meta.url), "utf8"));
  await sql(`insert into public.study_rooms(id, owner_id) select ('20000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, '${owner}' from generate_series(1, 2) n;
    update public.membership_settings set enforced = true;`);

  const file = (n, wait = "") => sql(`begin; insert into public.documents(room_id, owner_id) values('${room(n)}', '${owner}'); ${wait} commit;`);
  const first = file(1, "select pg_sleep(2);");
  await new Promise((resolve) => setTimeout(resolve, 400));
  const [one, two] = await Promise.allSettled([first, file(2)]);
  assert.equal(one.status, "fulfilled", one.reason?.message);
  assert.equal(two.status, "rejected", "the second class opened as well");
  assert.match(two.reason.message, /class_limit/);
  assert.equal(await sql(`select public.classes_in_use('${owner}')`), "1");
});
