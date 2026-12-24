-- The family plan. One class is free with everything in it. The plan opens every class.
--
-- Studigo keeps this record itself. Stripe (web) and Apple through RevenueCat (iPhone and iPad)
-- tell the server that something changed; the server then asks them for the current state and
-- saves that, so a repeated, late or out-of-order notice can never grant or remove a plan.
--
-- A browser can insert a class directly through PostgREST, so the limit lives here.
-- It does nothing until membership_settings.enforced is set to true.

create table if not exists public.membership_settings (
  id boolean primary key default true check (id),
  enforced boolean not null default false,
  free_classes integer not null default 1 check (free_classes between 1 and 100)
);
insert into public.membership_settings (id) values (true) on conflict do nothing;

create table if not exists public.family_memberships (
  source text not null check (source in ('web', 'apple')),
  subscription_ref text not null check (length(subscription_ref) between 1 and 255),
  owner_id uuid not null references auth.users(id) on delete cascade,
  customer_ref text check (length(customer_ref) <= 255),
  state text not null check (state in ('active', 'grace', 'ended')),
  renews boolean not null default true,
  ends_at timestamptz,
  -- When the server asked the payment service. An older answer never replaces a newer one.
  seen_at timestamptz not null,
  primary key (source, subscription_ref)
);
create index if not exists family_memberships_owner_idx on public.family_memberships (owner_id);

-- What arrived and what was done with it, for support and audit. No card, name or email.
create table if not exists public.membership_events (
  source text not null check (source in ('web', 'apple')),
  event_id text not null check (length(event_id) between 1 and 255),
  owner_id uuid references auth.users(id) on delete cascade,
  outcome text not null,
  received_at timestamptz not null default now(),
  primary key (source, event_id)
);

alter table public.membership_settings enable row level security;
alter table public.family_memberships enable row level security;
alter table public.membership_events enable row level security;
-- No policies: only the server reads these tables. A signed-in family reads class_allowance().
revoke all on public.membership_settings, public.family_memberships, public.membership_events from public, anon, authenticated;
grant select, insert, update, delete on public.membership_settings, public.family_memberships, public.membership_events to service_role;

-- A renewal notice can be hours late, so a plan that renews keeps working for three days past its date.
create or replace function public.has_family_plan(p_owner_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.family_memberships m
    where m.owner_id = p_owner_id and m.state in ('active', 'grace')
      and (m.ends_at is null or m.ends_at + (case when m.renews then interval '3 days' else interval '0' end) > now())
  );
$$;

-- Only a class with a file in it counts. An empty class, or the practice sample, is always free.
create or replace function public.classes_in_use(p_owner_id uuid, p_except uuid default null)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.study_rooms r
  where r.owner_id = p_owner_id and r.id is distinct from p_except
    and exists (select 1 from public.documents d where d.room_id = r.id);
$$;

create or replace function public.class_allowance()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_settings public.membership_settings;
  v_member public.family_memberships;
  v_plan boolean;
  v_used integer;
begin
  if v_owner is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  select * into v_settings from public.membership_settings where id;
  v_plan := public.has_family_plan(v_owner);
  v_used := public.classes_in_use(v_owner);
  -- The one that matters most to the family: working first, then the one that lasts longest.
  select * into v_member from public.family_memberships m where m.owner_id = v_owner
    order by (m.state in ('active', 'grace')) desc, m.ends_at desc nulls first limit 1;
  return jsonb_build_object(
    'enforced', coalesce(v_settings.enforced, false), 'plan', v_plan,
    'used', v_used, 'free', coalesce(v_settings.free_classes, 1),
    'canAdd', not coalesce(v_settings.enforced, false) or v_plan or v_used < v_settings.free_classes,
    'source', v_member.source, 'state', v_member.state, 'renews', v_member.renews, 'endsAt', v_member.ends_at
  );
end;
$$;

-- Nothing a child already has is ever locked: only a new class, or the first file of one, is checked.
create or replace function public.require_class_allowance()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_settings public.membership_settings;
  v_room uuid;
begin
  select * into v_settings from public.membership_settings where id;
  if not coalesce(v_settings.enforced, false) or public.has_family_plan(new.owner_id) then return new; end if;
  if tg_table_name = 'documents' then
    v_room := new.room_id;
    -- A class they have practiced in stays theirs, even while they swap its only file for a better one.
    if exists (select 1 from public.documents d where d.room_id = v_room)
      or exists (select 1 from public.quiz_attempts a where a.room_id = v_room) then return new; end if;
  end if;
  -- Two tabs at once: the second waits here and then counts the first one's class.
  perform pg_advisory_xact_lock(hashtextextended('family-plan:' || new.owner_id::text, 0));
  if public.classes_in_use(new.owner_id, v_room) >= v_settings.free_classes then
    raise exception 'class_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists study_rooms_class_allowance on public.study_rooms;
create trigger study_rooms_class_allowance before insert on public.study_rooms
  for each row execute function public.require_class_allowance();
drop trigger if exists documents_class_allowance on public.documents;
create trigger documents_class_allowance before insert on public.documents
  for each row execute function public.require_class_allowance();

create or replace function public.record_membership(
  p_event_id text, p_source text, p_subscription_ref text, p_owner_id uuid, p_customer_ref text,
  p_state text, p_renews boolean, p_ends_at timestamptz, p_seen_at timestamptz
) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_current public.family_memberships;
  v_outcome text := 'saved';
begin
  -- A deleted account can still receive its last notices. There is nothing left to change.
  if not exists (select 1 from auth.users u where u.id = p_owner_id) then return 'no_account'; end if;
  perform pg_advisory_xact_lock(hashtextextended('family-plan:' || p_owner_id::text, 0));
  select * into v_current from public.family_memberships
    where source = p_source and subscription_ref = p_subscription_ref for update;
  if found and v_current.owner_id <> p_owner_id then
    v_outcome := 'other_account';
  elsif found and v_current.seen_at > p_seen_at then
    v_outcome := 'older';
  else
    insert into public.family_memberships as m
      (source, subscription_ref, owner_id, customer_ref, state, renews, ends_at, seen_at)
    values (p_source, p_subscription_ref, p_owner_id, p_customer_ref, p_state, p_renews, p_ends_at, p_seen_at)
    on conflict (source, subscription_ref) do update set
      customer_ref = coalesce(excluded.customer_ref, m.customer_ref), state = excluded.state,
      renews = excluded.renews, ends_at = excluded.ends_at, seen_at = excluded.seen_at;
    -- Beta accounts are deleted a few days after sign-up. A family that pays is never on that clock, during or after.
    if p_state in ('active', 'grace') then delete from public.account_retention r where r.user_id = p_owner_id; end if;
  end if;
  insert into public.membership_events (source, event_id, owner_id, outcome)
  values (p_source, p_event_id, p_owner_id, v_outcome) on conflict do nothing;
  return v_outcome;
end;
$$;

revoke execute on function public.has_family_plan(uuid), public.classes_in_use(uuid, uuid), public.require_class_allowance(),
  public.record_membership(text, text, text, uuid, text, text, boolean, timestamptz, timestamptz), public.class_allowance()
  from public, anon, authenticated;
grant execute on function public.class_allowance() to authenticated;
grant execute on function public.has_family_plan(uuid), public.classes_in_use(uuid, uuid),
  public.record_membership(text, text, text, uuid, text, text, boolean, timestamptz, timestamptz) to service_role;
