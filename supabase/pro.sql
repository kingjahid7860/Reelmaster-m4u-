-- =====================================================================
-- Reelmaster m4u — PRO update (AutoPay, plans, coupons, referral,
-- Telegram alerts, first comment, smart captions)
-- Run ONLY in the OLD Supabase (the one in NEXT_PUBLIC_SUPABASE_URL):
-- SQL Editor → New query → paste → Run. Safe to run more than once.
-- Run supabase/admin.sql first if you have not run it yet.
-- =====================================================================

-- 1. Plans (Basic / Pro / ...). daily_limit empty = unlimited reels.
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price_inr numeric(10,2) not null default 199,
  days integer not null default 30,
  daily_limit integer,
  intro_price_inr numeric(10,2),
  intro_days integer,
  active boolean not null default true,
  sort integer not null default 0,
  rzp_plan_id text,
  rzp_plan_amount integer,
  rzp_plan_days integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Default "Premium" plan (only if there is no plan yet)
insert into public.plans (name, price_inr, days, daily_limit, intro_price_inr, intro_days, sort)
select 'Premium', 199, 30, null, 10, 30, 1
where not exists (select 1 from public.plans);

-- 2. Coupons / promo codes
create table if not exists public.coupons (
  code text primary key,
  kind text not null default 'percent',      -- 'percent' or 'flat'
  value numeric(10,2) not null default 10,
  max_uses integer,                          -- empty = unlimited
  used_count integer not null default 0,
  expires_at timestamptz,
  plan_id uuid,                              -- empty = all plans
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);

-- 3. Smart caption library (admin adds own lines / hashtags)
create table if not exists public.caption_library (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  lang text not null default 'hinglish',     -- hindi / english / hinglish
  kind text not null default 'line',         -- 'line' or 'hashtag'
  text text not null,
  created_at timestamptz not null default now()
);

-- 4. Telegram connect codes
create table if not exists public.telegram_links (
  code text primary key,
  ig_user_id text not null,
  created_at timestamptz not null default now()
);

-- 5. New columns
alter table public.instagram_accounts add column if not exists plan_id uuid;
alter table public.instagram_accounts add column if not exists subscription_id text;
alter table public.instagram_accounts add column if not exists subscription_status text;
alter table public.instagram_accounts add column if not exists subscription_plan_id uuid;
alter table public.instagram_accounts add column if not exists intro_used boolean not null default false;
alter table public.instagram_accounts add column if not exists referral_code text;
alter table public.instagram_accounts add column if not exists referred_by text;
alter table public.instagram_accounts add column if not exists referral_rewarded boolean not null default false;
alter table public.instagram_accounts add column if not exists telegram_chat_id text;
create unique index if not exists instagram_accounts_referral_code_uidx
  on public.instagram_accounts (referral_code) where referral_code is not null;
create index if not exists instagram_accounts_subscription_idx on public.instagram_accounts (subscription_id);

alter table public.payments alter column razorpay_order_id drop not null;
alter table public.payments add column if not exists subscription_id text;
alter table public.payments add column if not exists coupon_code text;
alter table public.payments add column if not exists plan_id uuid;

alter table public.posts add column if not exists first_comment text;
alter table public.posts add column if not exists first_comment_status text;

-- 6. Security: only the server key can read / write
alter table public.plans enable row level security;
alter table public.coupons enable row level security;
alter table public.caption_library enable row level security;
alter table public.telegram_links enable row level security;

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- Coupon counter (+1 safely)
create or replace function public.use_coupon(p_code text)
returns void language sql security definer set search_path = public as $$
  update public.coupons set used_count = used_count + 1 where code = p_code;
$$;
revoke all on function public.use_coupon(text) from public, anon, authenticated;
grant execute on function public.use_coupon(text) to service_role;

notify pgrst, 'reload schema';
