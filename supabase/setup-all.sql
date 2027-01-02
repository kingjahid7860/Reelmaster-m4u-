-- =====================================================================
-- Reelmaster m4u — FULL SETUP (all SQL in one file)
-- Supabase (main project) → SQL Editor → New query → paste ALL → Run.
-- Safe to run again; nothing is deleted.
-- =====================================================================

-- ############ schema.sql ############
create extension if not exists pgcrypto;

-- 1. Instagram accounts
create table if not exists public.instagram_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id text,
  ig_user_id text not null,
  ig_username text,
  profile_picture_url text,
  access_token text,
  token_expires_at timestamptz,
  premium_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.instagram_accounts add column if not exists user_id text;
alter table public.instagram_accounts add column if not exists ig_username text;
alter table public.instagram_accounts add column if not exists profile_picture_url text;
alter table public.instagram_accounts add column if not exists access_token text;
alter table public.instagram_accounts add column if not exists token_expires_at timestamptz;
alter table public.instagram_accounts add column if not exists premium_until timestamptz;
alter table public.instagram_accounts add column if not exists created_at timestamptz not null default now();
alter table public.instagram_accounts add column if not exists updated_at timestamptz not null default now();

create unique index if not exists instagram_accounts_ig_user_id_uidx
  on public.instagram_accounts (ig_user_id);

-- 2. Posts (also works as the background publishing queue)
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  ig_user_id text not null,
  caption text,
  status text not null default 'queued',
  created_at timestamptz not null default now()
);

alter table public.posts add column if not exists ig_user_id text;
alter table public.posts add column if not exists caption text;
alter table public.posts add column if not exists status text default 'queued';
alter table public.posts add column if not exists video_url text;
alter table public.posts add column if not exists storage_path text;
alter table public.posts add column if not exists file_size bigint default 0;
alter table public.posts add column if not exists storage_deleted boolean not null default false;
alter table public.posts add column if not exists thumb_offset_ms integer;
alter table public.posts add column if not exists scheduled_at timestamptz default now();
alter table public.posts add column if not exists creation_id text;
alter table public.posts add column if not exists processing_started_at timestamptz;
alter table public.posts add column if not exists attempts integer default 0;
alter table public.posts add column if not exists ig_media_id text;
alter table public.posts add column if not exists permalink text;
alter table public.posts add column if not exists thumbnail_url text;
alter table public.posts add column if not exists views_count bigint default 0;
alter table public.posts add column if not exists likes_count bigint default 0;
alter table public.posts add column if not exists comments_count bigint default 0;
alter table public.posts add column if not exists shares_count bigint default 0;
alter table public.posts add column if not exists saves_count bigint default 0;
alter table public.posts add column if not exists reach_count bigint default 0;
alter table public.posts add column if not exists error_message text;
alter table public.posts add column if not exists published_at timestamptz;
alter table public.posts add column if not exists last_synced_at timestamptz;
alter table public.posts add column if not exists expires_at timestamptz;
alter table public.posts add column if not exists created_at timestamptz not null default now();
alter table public.posts add column if not exists updated_at timestamptz not null default now();

-- Old versions had extra required columns / status rules that block the new queue.
do $$
declare
  col text;
  con record;
begin
  foreach col in array array['user_id', 'media_id', 'video_url', 'caption', 'permalink', 'ig_media_id', 'expires_at']
  loop
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'posts'
        and column_name = col and is_nullable = 'NO'
    ) then
      execute format('alter table public.posts alter column %I drop not null', col);
    end if;
  end loop;

  for con in
    select conname from pg_constraint
    where conrelid = 'public.posts'::regclass and contype = 'c'
  loop
    execute format('alter table public.posts drop constraint %I', con.conname);
  end loop;
end $$;

update public.posts set storage_deleted = true where storage_path is null;
update public.posts
  set expires_at = coalesce(created_at, now()) + interval '7 days'
  where expires_at is null;

create index if not exists posts_user_created_idx on public.posts (ig_user_id, created_at desc);
create index if not exists posts_queue_idx on public.posts (status, scheduled_at);
create index if not exists posts_sync_idx on public.posts (status, last_synced_at);

-- 3. Caption templates & hashtag sets
create table if not exists public.caption_templates (
  id uuid primary key default gen_random_uuid(),
  ig_user_id text not null,
  name text not null,
  text text not null,
  kind text not null default 'caption',
  created_at timestamptz not null default now()
);
create index if not exists caption_templates_user_idx on public.caption_templates (ig_user_id);

-- 4. Payments (Razorpay)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  ig_user_id text not null,
  razorpay_order_id text not null,
  razorpay_payment_id text not null unique,
  amount_paise integer not null default 0,
  status text not null default 'paid',
  created_at timestamptz not null default now()
);

-- 5. Security: only the server (service role key) can read / write
alter table public.instagram_accounts enable row level security;
alter table public.posts enable row level security;
alter table public.caption_templates enable row level security;
alter table public.payments enable row level security;

-- 6. Storage bucket for videos (public read, needed by Instagram)
insert into storage.buckets (id, name, public)
values ('reels', 'reels', true)
on conflict (id) do update set public = true;

-- ############ users.sql ############
create table if not exists public.user_instagram_accounts (
  user_id uuid not null references auth.users (id) on delete cascade,
  ig_user_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, ig_user_id)
);

create index if not exists user_instagram_accounts_ig_idx
  on public.user_instagram_accounts (ig_user_id);

alter table public.user_instagram_accounts enable row level security;

do $$
begin
  if to_regclass('public.instagram_accounts') is not null then
    execute 'create index if not exists instagram_accounts_premium_idx on public.instagram_accounts (premium_until)';
  end if;
end $$;

notify pgrst, 'reload schema';

-- ############ admin.sql ############
create table if not exists public.app_settings (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_blocks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_logs (
  id uuid primary key default gen_random_uuid(),
  admin_email text,
  action text not null,
  target text,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_logs_created_idx on public.admin_logs (created_at desc);

alter table public.payments alter column razorpay_order_id drop not null;
alter table public.payments add column if not exists method text default 'razorpay';
alter table public.payments add column if not exists note text;
alter table public.payments add column if not exists premium_days integer;

alter table public.app_settings enable row level security;
alter table public.user_blocks enable row level security;
alter table public.admin_logs enable row level security;

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

notify pgrst, 'reload schema';

-- ############ pro.sql ############
-- 1. Plans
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

insert into public.plans (name, price_inr, days, daily_limit, intro_price_inr, intro_days, sort)
select 'Premium', 199, 30, null, 10, 30, 1
where not exists (select 1 from public.plans);

-- 2. Coupons
create table if not exists public.coupons (
  code text primary key,
  kind text not null default 'percent',
  value numeric(10,2) not null default 10,
  max_uses integer,
  used_count integer not null default 0,
  expires_at timestamptz,
  plan_id uuid,
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);

-- 3. Smart caption library
create table if not exists public.caption_library (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  lang text not null default 'hinglish',
  kind text not null default 'line',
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

-- 6. Security
alter table public.plans enable row level security;
alter table public.coupons enable row level security;
alter table public.caption_library enable row level security;
alter table public.telegram_links enable row level security;

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

create or replace function public.use_coupon(p_code text)
returns void language sql security definer set search_path = public as $$
  update public.coupons set used_count = used_count + 1 where code = p_code;
$$;
revoke all on function public.use_coupon(text) from public, anon, authenticated;
grant execute on function public.use_coupon(text) to service_role;

notify pgrst, 'reload schema';

-- ############ upi.sql ############
create table if not exists public.upi_payments (
  id uuid primary key default gen_random_uuid(),
  ig_user_id text not null,
  ig_username text,
  user_id text,
  utr text not null,
  amount_inr numeric(10,2) not null default 0,
  days integer not null default 30,
  plan_id text,
  plan_name text,
  coupon_code text,
  intro boolean not null default false,
  status text not null default 'pending',
  note text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists upi_payments_utr_uidx on public.upi_payments (upper(utr));
create index if not exists upi_payments_status_idx on public.upi_payments (status, created_at desc);
create index if not exists upi_payments_user_idx on public.upi_payments (ig_user_id, created_at desc);

alter table public.upi_payments enable row level security;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;

notify pgrst, 'reload schema';
