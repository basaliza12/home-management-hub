-- ============================================================================
-- Home Management Hub — Supabase PostgreSQL & Realtime Schema
-- Run this entire script in your Supabase Project -> SQL Editor.
-- Safe & idempotent: can be re-run without errors.
-- ============================================================================

-- 1. Helper trigger function for automatic updated_at timestamps
create or replace function public.hmh_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. Households table (workspace metadata, preferences, and hub operational data)
create table if not exists public.households (
  id text primary key,
  household_name text not null default 'Home Management Hub',
  currency text not null default 'UGX' check (currency in ('UGX', 'USD')),
  preferences jsonb not null default '{}'::jsonb,
  hub_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_households_updated_at on public.households;
create trigger trg_households_updated_at
  before update on public.households
  for each row
  execute function public.hmh_set_updated_at();

-- 3. Household members table (accounts, roles, member rights, PIN hashes/salts, presence)
create table if not exists public.household_members (
  id text primary key,
  household_id text not null references public.households(id) on delete cascade,
  name text not null,
  first_name text,
  middle_name text,
  surname text,
  role text not null,
  email text not null,
  phone text,
  photo_url text,
  birthday text,
  dietary_notes text,
  is_admin boolean not null default false,
  account_label text,
  rights jsonb not null default '{}'::jsonb,
  notification_prefs jsonb not null default '{}'::jsonb,
  pin_hash text,
  pin_salt text,
  must_change_pin boolean not null default true,
  temp_pin_issued_at timestamptz,
  invitation_token text,
  invitation_status text,
  invited_at timestamptz,
  is_online boolean not null default false,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_household_members_household_id
  on public.household_members(household_id);

create index if not exists idx_household_members_email_lower
  on public.household_members(lower(email));

drop trigger if exists trg_household_members_updated_at on public.household_members;
create trigger trg_household_members_updated_at
  before update on public.household_members
  for each row
  execute function public.hmh_set_updated_at();

-- 4. Member WebAuthn passkeys table (biometric / Face ID / Touch ID credentials)
create table if not exists public.member_passkeys (
  member_id text primary key references public.household_members(id) on delete cascade,
  household_id text not null references public.households(id) on delete cascade,
  credential_id text not null,
  device_name text,
  registered_at timestamptz not null default now()
);

create index if not exists idx_member_passkeys_household_id
  on public.member_passkeys(household_id);

-- 5. App-wide settings table (environment mode & daily devotion preferences)
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_app_settings_updated_at on public.app_settings;
create trigger trg_app_settings_updated_at
  before update on public.app_settings
  for each row
  execute function public.hmh_set_updated_at();

-- 6. Row Level Security (RLS)
-- Enabled on all tables with policies for the Vite client (anon & authenticated roles)
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.member_passkeys enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists "hmh_households_all" on public.households;
create policy "hmh_households_all"
  on public.households
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "hmh_household_members_all" on public.household_members;
create policy "hmh_household_members_all"
  on public.household_members
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "hmh_member_passkeys_all" on public.member_passkeys;
create policy "hmh_member_passkeys_all"
  on public.member_passkeys
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "hmh_app_settings_all" on public.app_settings;
create policy "hmh_app_settings_all"
  on public.app_settings
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 7. Realtime publication setup (REPLICA IDENTITY FULL ensures DELETE/UPDATE payloads work across devices)
alter table public.households replica identity full;
alter table public.household_members replica identity full;
alter table public.member_passkeys replica identity full;
alter table public.app_settings replica identity full;

do $$
declare
  tbl text;
begin
  foreach tbl in array array['households', 'household_members', 'member_passkeys', 'app_settings']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end
$$;
