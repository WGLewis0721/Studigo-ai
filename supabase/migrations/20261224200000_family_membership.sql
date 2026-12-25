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
  subscription_ref text,
  outcome text not null,
  received_at timestamptz not null default now(),
  primary key (source, event_id)
);

-- The page in the sample class, known by its contents: the server works the checksum out from the stored file.
-- A new wording of SAMPLE_PAGE (apps/web/lib/first-run.ts) adds its checksum here in a new migration, and the old ones stay.
create or replace function public.is_sample_page(p_checksum text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_checksum = any (array['b972a4606b6074197a78cd351e04a6717c9d0687f52f27a832f2faf7f2d2c08a']), false);
$$;

-- Classes that have had a file of their own in them. The sample page is not one, so practicing in the sample never uses up the free class.
create table if not exists public.membership_classes (
  room_id uuid primary key references public.study_rooms(id) on delete cascade,
  opened_at timestamptz not null default now()
);
insert into public.membership_classes (room_id) select distinct room_id from public.documents
  where status <> 'uploaded' and not public.is_sample_page(checksum) on conflict do nothing;

alter table public.membership_settings enable row level security;
alter table public.membership_classes enable row level security;
alter table public.family_memberships enable row level security;
alter table public.membership_events enable row level security;
-- No policies: only the server reads these tables. A signed-in family reads class_allowance().
revoke all on public.membership_settings, public.membership_classes, public.family_memberships, public.membership_events from public, anon, authenticated;
grant select, insert, update, delete on public.membership_settings, public.membership_classes, public.family_memberships, public.membership_events to service_role;

-- A renewal notice can be hours late, so a plan that renews keeps working for three days past its date.
create or replace function public.has_family_plan(p_owner_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.family_memberships m
    where m.owner_id = p_owner_id and m.state in ('active', 'grace')
      and (m.ends_at is null or m.ends_at + (case when m.renews then interval '3 days' else interval '0' end) > now())
  );
$$;

-- A class counts while it has a file, or once it has had one and been practiced in. The second part lets a child swap
-- the only file, and stops the swap from opening another class. A file that failed, or that never finished arriving,
-- does not count: a lost connection must not use up the free class.
create or replace function public.class_in_use(p_room_id uuid)
returns boolean language sql volatile security definer set search_path = '' as $$
  select exists (
      select 1 from public.documents d where d.room_id = p_room_id and d.status <> 'failed' and not public.is_sample_page(d.checksum)
        and not (d.status = 'uploaded' and d.created_at < now() - interval '1 hour'))
    or (exists (select 1 from public.membership_classes c where c.room_id = p_room_id)
      and exists (select 1 from public.quiz_attempts a where a.room_id = p_room_id));
$$;

create or replace function public.classes_in_use(p_owner_id uuid, p_except uuid default null)
returns integer language sql volatile security definer set search_path = '' as $$
  select count(*)::integer from public.study_rooms r
  where r.owner_id = p_owner_id and r.id is distinct from p_except and public.class_in_use(r.id);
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
    if public.class_in_use(v_room) then return new; end if;
  end if;
  -- Two tabs at once: the second waits here and then counts the first one's class.
  perform pg_advisory_xact_lock(hashtextextended('family-plan:' || new.owner_id::text, 0));
  if public.classes_in_use(new.owner_id, v_room) >= v_settings.free_classes then
    raise exception 'class_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public.mark_class_opened()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Which file it is becomes known when it has arrived.
  if new.status <> 'uploaded' and not public.is_sample_page(new.checksum) then
    insert into public.membership_classes (room_id) values (new.room_id) on conflict do nothing;
  end if;
  return null;
end;
$$;

drop trigger if exists documents_mark_class_opened on public.documents;
create trigger documents_mark_class_opened after insert or update of status, checksum on public.documents
  for each row execute function public.mark_class_opened();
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
  -- A deleted account can still receive notices. The record is kept without an owner, so support can find a plan nobody can use.
  if not exists (select 1 from auth.users u where u.id = p_owner_id) then
    insert into public.membership_events (source, event_id, subscription_ref, outcome)
    values (p_source, p_event_id, p_subscription_ref, 'no_account') on conflict do nothing;
    return 'no_account';
  end if;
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
    if p_state in ('active', 'grace') then
      delete from public.account_retention r where r.user_id = p_owner_id;
      if p_source = 'web' and exists (select 1 from public.family_memberships m where m.owner_id = p_owner_id and m.source = 'web'
        and m.subscription_ref <> p_subscription_ref and m.state in ('active', 'grace')) then v_outcome := 'second_plan'; end if;
    end if;
  end if;
  insert into public.membership_events (source, event_id, owner_id, subscription_ref, outcome)
  values (p_source, p_event_id, p_owner_id, p_subscription_ref, v_outcome) on conflict do nothing;
  return v_outcome;
end;
$$;

-- A family on Stripe's page must not have their account deleted under them. A payment page lasts a day.
create or replace function public.hold_account_for_checkout(p_owner_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.account_retention set expires_at = greatest(expires_at, now() + interval '3 days') where user_id = p_owner_id;
$$;

revoke execute on function public.is_sample_page(text), public.has_family_plan(uuid), public.class_in_use(uuid), public.classes_in_use(uuid, uuid), public.require_class_allowance(),
  public.mark_class_opened(), public.hold_account_for_checkout(uuid),
  public.record_membership(text, text, text, uuid, text, text, boolean, timestamptz, timestamptz), public.class_allowance()
  from public, anon, authenticated;
grant execute on function public.class_allowance() to authenticated;
grant execute on function public.has_family_plan(uuid), public.class_in_use(uuid), public.classes_in_use(uuid, uuid), public.hold_account_for_checkout(uuid),
  public.record_membership(text, text, text, uuid, text, text, boolean, timestamptz, timestamptz) to service_role;
