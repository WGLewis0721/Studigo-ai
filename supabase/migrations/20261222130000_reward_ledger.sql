-- One ledger for everything a student has earned: in lessons today, in games later.
-- Rows are only ever added. A slip in a lesson can take a stamp off Progress, but
-- nothing here is taken back, so what a student won stays theirs.
-- The contract for other clients is docs/program/LEDGER_CONTRACT.md.
create table public.reward_ledger (
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('achievement', 'item')),
  -- What was earned, such as learn:own:<topic id> or goggles. Never a title or an answer.
  key text not null check (length(key) between 2 and 160 and key ~ '^[a-z0-9][a-z0-9:._-]*$'),
  source text not null check (source ~ '^[a-z][a-z0-9-]{1,39}$'),
  -- Ids and counts that show why. No text a student wrote or uploaded.
  evidence jsonb not null default '{}'::jsonb check (jsonb_typeof(evidence) = 'object' and length(evidence::text) <= 2000),
  earned_at timestamptz not null check (isfinite(earned_at)),
  recorded_at timestamptz not null default now(),
  primary key (owner_id, kind, key)
);
alter table public.reward_ledger enable row level security;
create policy reward_ledger_read_own on public.reward_ledger for select to authenticated
  using (owner_id = (select auth.uid()));
-- No role may change or delete a row. Deleting the account still removes them all.
revoke all on public.reward_ledger from public, anon, authenticated, service_role;
grant select on public.reward_ledger to authenticated;
grant select, insert on public.reward_ledger to service_role;

-- What Studigo has on, and which wins the student has already been shown.
create table public.companion_appearance (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  -- One item for each place it can go, such as {"head": "goggles"}.
  wearing jsonb not null default '{}'::jsonb check (jsonb_typeof(wearing) = 'object' and length(wearing::text) <= 1000),
  revealed text[] not null default '{}' check (cardinality(revealed) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.companion_appearance enable row level security;
create policy companion_appearance_read_own on public.companion_appearance for select to authenticated
  using (owner_id = (select auth.uid()));
revoke all on public.companion_appearance from public, anon, authenticated, service_role;
grant select on public.companion_appearance to authenticated;
grant select, insert, update on public.companion_appearance to service_role;

-- The last word on ownership is here, so no client and no game can dress him in something unearned.
create function public.check_companion_appearance() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if exists (
    select 1 from jsonb_each(new.wearing) as worn(place, item)
    where worn.place not in ('eyes', 'head', 'neck', 'body', 'tail')
      or jsonb_typeof(worn.item) <> 'string'
      or not exists (
        select 1 from reward_ledger as owned
        where owned.owner_id = new.owner_id and owned.kind = 'item' and owned.key = worn.item #>> '{}'
      )
  ) then
    raise exception 'That item has not been earned' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.check_companion_appearance() from public, anon, authenticated;
create trigger companion_appearance_owned before insert or update on public.companion_appearance
  for each row execute function public.check_companion_appearance();
