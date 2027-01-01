-- =====================================================================
-- Reelmaster m4u — Advanced Admin Panel setup
-- Supabase (the one on Vercel) → SQL Editor → New query → paste → Run
-- Safe to run more than once.
-- =====================================================================

-- Settings changed from the admin panel (price, limits, maintenance ...)
create table if not exists public.app_settings (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);

-- Blocked website users
create table if not exists public.user_blocks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text,
  created_at timestamptz not null default now()
);

-- Record of everything the admin does
create table if not exists public.admin_logs (
  id uuid primary key default gen_random_uuid(),
  admin_email text,
  action text not null,
  target text,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_logs_created_idx on public.admin_logs (created_at desc);

-- Manual payments (UPI / cash) have no Razorpay id
alter table public.payments alter column razorpay_order_id drop not null;
alter table public.payments add column if not exists method text default 'razorpay';
alter table public.payments add column if not exists note text;
alter table public.payments add column if not exists premium_days integer;

alter table public.app_settings enable row level security;
alter table public.user_blocks enable row level security;
alter table public.admin_logs enable row level security;

-- Only the server key can read / write
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

notify pgrst, 'reload schema';
