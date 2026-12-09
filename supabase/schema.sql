-- ============================================================
-- رفيق (Rafeek) — Supabase PostgreSQL Schema & RLS Policies
-- Matches SRS v1.0 (Sections 4.2, 7.3)
-- ============================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- 1. couples (الأزواج)
create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  invite_code varchar(8) unique not null,
  partner_1_id uuid not null,
  partner_2_id uuid null,
  invite_expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

-- 2. users (المستخدمون — profiles linked to auth.users)
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name varchar(100) not null,
  email varchar(150) unique not null,
  couple_id uuid null references public.couples(id) on delete set null,
  push_subscription jsonb null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Add foreign keys on couples after users table exists
alter table public.couples
  drop constraint if exists couples_partner_1_fkey,
  add constraint couples_partner_1_fkey foreign key (partner_1_id) references public.users(id) on delete cascade;

alter table public.couples
  drop constraint if exists couples_partner_2_fkey,
  add constraint couples_partner_2_fkey foreign key (partner_2_id) references public.users(id) on delete set null;

-- 3. habits (الأهداف والعادات)
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  owner_id uuid null references public.users(id) on delete cascade, -- NULL means shared habit
  title varchar(150) not null check (char_length(trim(title)) >= 2 and char_length(title) <= 100),
  category varchar(50) not null check (category in ('worship', 'health', 'learning', 'personal')),
  target_days int not null default 21 check (target_days > 0 and target_days <= 365),
  current_streak int not null default 0 check (current_streak >= 0),
  allow_rest_day boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. daily_logs (سجل الإنجاز اليومي)
create table if not exists public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  log_date date not null check (log_date <= (current_date + 1)), -- allows timezone & 3AM grace period
  is_completed boolean not null default true,
  is_rest_day boolean not null default false,
  completed_at timestamptz not null default now()
);

-- 5. cheers (رسائل التشجيع السريعة)
create table if not exists public.cheers (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  sender_id uuid not null references public.users(id) on delete cascade,
  receiver_id uuid not null references public.users(id) on delete cascade,
  message varchar(200) not null,
  created_at timestamptz not null default now()
);

-- 6. ludo_matches (مباراة لودو أونلاين لحظية بين الزوجين)
create table if not exists public.ludo_matches (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null unique references public.couples(id) on delete cascade,
  player_0_id uuid not null references public.users(id) on delete cascade,
  player_1_id uuid not null references public.users(id) on delete cascade,
  state jsonb not null,
  updated_by uuid null references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ============================================================
-- Indexes (SRS 7.3.3)
-- ============================================================
create unique index if not exists idx_daily_log_unique
  on public.daily_logs (habit_id, user_id, log_date);

create index if not exists idx_habits_couple
  on public.habits (couple_id);

create index if not exists idx_cheers_couple_created
  on public.cheers (couple_id, created_at desc);

-- ============================================================
-- Helper function for RLS: current user's couple_id
-- ============================================================
create or replace function public.current_user_couple_id()
returns uuid
language sql
security definer
stable
as $$
  select couple_id from public.users where id = auth.uid();
$$;

-- ============================================================
-- Row-Level Security (NFR-SC-02)
-- ============================================================
alter table public.users enable row level security;
alter table public.couples enable row level security;
alter table public.habits enable row level security;
alter table public.daily_logs enable row level security;
alter table public.cheers enable row level security;
alter table public.ludo_matches enable row level security;

-- Users: read own profile or partner's profile in same couple
create policy "Users can view self and partner"
  on public.users for select
  using (id = auth.uid() or (couple_id is not null and couple_id = public.current_user_couple_id()));

create policy "Users can insert own profile"
  on public.users for insert
  with check (id = auth.uid());

create policy "Users can update own profile"
  on public.users for update
  using (id = auth.uid());

-- Couples: only members can view/update their couple
create policy "Couple members can view their couple"
  on public.couples for select
  using (partner_1_id = auth.uid() or partner_2_id = auth.uid());

create policy "Users can create a couple invite"
  on public.couples for insert
  with check (partner_1_id = auth.uid());

-- Habits: isolated strictly by couple_id
create policy "Couple members can read habits"
  on public.habits for select
  using (couple_id = public.current_user_couple_id());

create policy "Couple members can create habits"
  on public.habits for insert
  with check (couple_id = public.current_user_couple_id());

create policy "Couple members can update habits"
  on public.habits for update
  using (couple_id = public.current_user_couple_id());

create policy "Couple members can delete habits"
  on public.habits for delete
  using (couple_id = public.current_user_couple_id());

-- Daily logs: isolated strictly by couple_id via habits
create policy "Couple members can read daily logs"
  on public.daily_logs for select
  using (
    exists (
      select 1 from public.habits h
      where h.id = daily_logs.habit_id
        and h.couple_id = public.current_user_couple_id()
    )
  );

create policy "Users can upsert own daily logs"
  on public.daily_logs for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.habits h
      where h.id = daily_logs.habit_id
        and h.couple_id = public.current_user_couple_id()
    )
  );

create policy "Users can update own daily logs"
  on public.daily_logs for update
  using (user_id = auth.uid());

-- Cheers: isolated strictly by couple_id
create policy "Couple members can read cheers"
  on public.cheers for select
  using (couple_id = public.current_user_couple_id());

create policy "Couple members can send cheers"
  on public.cheers for insert
  with check (
    couple_id = public.current_user_couple_id()
    and sender_id = auth.uid()
  );

-- Ludo Matches: isolated strictly by couple_id
create policy "Couple members can read ludo match"
  on public.ludo_matches for select
  using (couple_id = public.current_user_couple_id());

create policy "Couple members can create ludo match"
  on public.ludo_matches for insert
  with check (couple_id = public.current_user_couple_id());

create policy "Couple members can update ludo match"
  on public.ludo_matches for update
  using (couple_id = public.current_user_couple_id());

-- ============================================================
-- RPC: Link Partner via Invite Code (NFR-SC-03: 24h expiry & single-use)
-- ============================================================
create or replace function public.link_partner_by_code(p_code text)
returns uuid
language plpgsql
security definer
as $$
declare
  v_couple public.couples%rowtype;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_couple
  from public.couples
  where upper(invite_code) = upper(trim(p_code))
    and partner_2_id is null
    and invite_expires_at > now()
  limit 1;

  if not found then
    raise exception 'رمز الدعوة غير صالح أو منتهي الصلاحية';
  end if;

  if v_couple.partner_1_id = v_uid then
    raise exception 'لا يمكنك ربط حسابك بنفسك';
  end if;

  update public.couples
  set partner_2_id = v_uid,
      invite_expires_at = now() -- expire immediately upon use (NFR-SC-03)
  where id = v_couple.id;

  update public.users
  set couple_id = v_couple.id,
      updated_at = now()
  where id = v_uid;

  return v_couple.id;
end;
$$;

-- ============================================================
-- Realtime Publications (NFR-PF-02)
-- ============================================================
alter publication supabase_realtime add table public.habits;
alter publication supabase_realtime add table public.daily_logs;
alter publication supabase_realtime add table public.cheers;
alter publication supabase_realtime add table public.couples;
alter publication supabase_realtime add table public.ludo_matches;
