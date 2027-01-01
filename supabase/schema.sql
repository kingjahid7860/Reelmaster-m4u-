-- =====================================================================
-- Reelmaster m4u — Database setup / upgrade
-- Supabase Dashboard → SQL Editor → New query → paste everything → Run
-- Safe to run more than once. Existing data is kept.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Instagram accounts
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 2. Posts (also works as the background publishing queue)
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 3. Caption templates & hashtag sets
-- ---------------------------------------------------------------------
create table if not exists public.caption_templates (
  id uuid primary key default gen_random_uuid(),
  ig_user_id text not null,
  name text not null,
  text text not null,
  kind text not null default 'caption',
  created_at timestamptz not null default now()
);
create index if not exists caption_templates_user_idx on public.caption_templates (ig_user_id);

-- ---------------------------------------------------------------------
-- 4. Payments (Razorpay)
-- ---------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  ig_user_id text not null,
  razorpay_order_id text not null,
  razorpay_payment_id text not null unique,
  amount_paise integer not null default 0,
  status text not null default 'paid',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 5. Security: only the server (service role key) can read / write
-- ---------------------------------------------------------------------
alter table public.instagram_accounts enable row level security;
alter table public.posts enable row level security;
alter table public.caption_templates enable row level security;
alter table public.payments enable row level security;

-- ---------------------------------------------------------------------
-- 6. Storage bucket for videos (public read, needed by Instagram)
--    Uploads use one-time signed URLs created by the server.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('reels', 'reels', true)
on conflict (id) do update set public = true;
