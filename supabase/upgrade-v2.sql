-- =====================================================================
-- Reelmaster m4u — UPGRADE v2
-- Run in your MAIN Supabase project → SQL Editor → New query → paste ALL → Run.
-- (NOT in the video-storage project, NOT in the failed-jobs project.)
-- Safe to run again; nothing is deleted.
--
-- Adds: Token Rotation Pool · live profile stats · Comment-to-DM automation ·
--       Free / Basic / Pro monthly limits · Logo Branding usage
-- =====================================================================

create extension if not exists pgcrypto;

-- 1. Instagram accounts: Page link (needed for DMs) + live profile stats cache
alter table public.instagram_accounts add column if not exists page_id text;
alter table public.instagram_accounts add column if not exists page_access_token text;
alter table public.instagram_accounts add column if not exists followers_count integer;
alter table public.instagram_accounts add column if not exists media_count integer;
alter table public.instagram_accounts add column if not exists insights jsonb;
alter table public.instagram_accounts add column if not exists insights_synced_at timestamptz;
create index if not exists instagram_accounts_page_idx on public.instagram_accounts (page_id);

-- +1 post count the moment a reel is published
create or replace function public.increment_media_count(p_ig_user_id text)
returns void language sql security definer set search_path = public as $$
  update public.instagram_accounts
     set media_count = coalesce(media_count, 0) + 1
   where ig_user_id = p_ig_user_id;
$$;
revoke all on function public.increment_media_count(text) from public, anon, authenticated;
grant execute on function public.increment_media_count(text) to service_role;

-- 2. Token Rotation Pool
create table if not exists public.token_pool (
  id uuid primary key default gen_random_uuid(),
  ig_user_id text not null,
  token text not null,
  token_hash text not null,
  token_kind text not null default 'user' check (token_kind in ('user', 'page', 'extra')),
  page_id text,
  label text,
  added_by text,
  status text not null default 'active' check (status in ('active', 'cooldown', 'invalid')),
  cooldown_until timestamptz,
  last_error text,
  fail_count integer not null default 0,
  use_count integer not null default 0,
  last_used_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ig_user_id, token_hash)
);
create index if not exists token_pool_account_idx on public.token_pool (ig_user_id, status, last_used_at);
alter table public.token_pool enable row level security;

-- 3. Comment-to-DM automations (one per reel)
create table if not exists public.comment_automations (
  id uuid primary key default gen_random_uuid(),
  ig_user_id text not null,
  media_id text not null,
  media_caption text,
  media_permalink text,
  media_thumbnail text,
  keyword text not null default '',
  match_mode text not null default 'contains' check (match_mode in ('any', 'contains', 'exact')),
  dm_message text not null,
  reply_enabled boolean not null default false,
  reply_message text,
  active boolean not null default true,
  deleted boolean not null default false,
  activated_at timestamptz,
  last_triggered_at timestamptz,
  last_polled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ig_user_id, media_id)
);
create index if not exists comment_automations_active_idx on public.comment_automations (ig_user_id, active, deleted);
create index if not exists comment_automations_activated_idx on public.comment_automations (ig_user_id, activated_at);
create index if not exists comment_automations_poll_idx on public.comment_automations (active, deleted, last_polled_at);
alter table public.comment_automations enable row level security;

-- 4. DM log (unique comment_id = never two DMs for one comment)
create table if not exists public.comment_dm_log (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid references public.comment_automations (id) on delete cascade,
  ig_user_id text not null,
  media_id text not null,
  comment_id text not null unique,
  comment_text text,
  commenter_id text,
  commenter_username text,
  source text not null default 'webhook',
  status text not null default 'processing',
  reply_status text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists comment_dm_log_account_idx on public.comment_dm_log (ig_user_id, created_at desc);
create index if not exists comment_dm_log_automation_idx on public.comment_dm_log (automation_id, status);
alter table public.comment_dm_log enable row level security;

-- 5. Usage counter (reels + logo videos per month; kept after reels are cleaned up)
create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  ig_user_id text not null,
  kind text not null check (kind in ('reel', 'logo_video')),
  ref_id text,
  meta jsonb,
  created_at timestamptz not null default now()
);
create index if not exists usage_events_month_idx on public.usage_events (ig_user_id, kind, created_at desc);
create index if not exists usage_events_ref_idx on public.usage_events (kind, ref_id);
alter table public.usage_events enable row level security;

-- Reels already queued / published this month count too (one time backfill)
insert into public.usage_events (ig_user_id, kind, ref_id, created_at)
select p.ig_user_id, 'reel', p.id::text, p.created_at
  from public.posts p
 where p.created_at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
   and p.status not in ('failed', 'cancelled')
   and not exists (select 1 from public.usage_events u where u.kind = 'reel' and u.ref_id = p.id::text);

-- 6. Plans: Free / Basic / Pro limits (empty = unlimited)
alter table public.plans add column if not exists tier text check (tier in ('basic', 'pro'));
alter table public.plans add column if not exists monthly_reel_limit integer;
alter table public.plans add column if not exists automation_limit integer;
alter table public.plans add column if not exists logo_video_limit integer;

-- Existing plans (first run only): up to ₹250 = Basic, above = Pro
update public.plans
   set tier = 'basic', monthly_reel_limit = 30, automation_limit = 50, logo_video_limit = 30
 where tier is null and price_inr <= 250;
update public.plans
   set tier = 'pro', monthly_reel_limit = null, automation_limit = null, logo_video_limit = null
 where tier is null;

-- Make sure a Basic ₹199 and a Pro ₹399 plan exist
insert into public.plans (name, price_inr, days, daily_limit, tier, monthly_reel_limit, automation_limit, logo_video_limit, active, sort)
select 'Basic', 199, 30, null, 'basic', 30, 50, 30, true, 1
 where not exists (select 1 from public.plans where tier = 'basic');
insert into public.plans (name, price_inr, days, daily_limit, tier, monthly_reel_limit, automation_limit, logo_video_limit, active, sort)
select 'Pro', 399, 30, null, 'pro', null, null, null, true, 2
 where not exists (select 1 from public.plans where tier = 'pro');

-- 7. Free plan defaults (change later in Admin → Settings)
insert into public.app_settings (key, value) values
  ('free_monthly_reel_limit', '5'::jsonb),
  ('free_automation_limit', '2'::jsonb),
  ('free_logo_video_limit', '3'::jsonb)
on conflict (key) do nothing;

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

notify pgrst, 'reload schema';
