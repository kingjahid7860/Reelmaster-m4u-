-- =====================================================================
-- Reelmaster m4u — Website users ↔ Instagram accounts
-- Supabase Dashboard → SQL Editor → New query → paste everything → Run
-- Safe to run more than once. Existing data is kept.
-- =====================================================================

-- Which Instagram accounts belong to which website login
create table if not exists public.user_instagram_accounts (
  user_id uuid not null references auth.users (id) on delete cascade,
  ig_user_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, ig_user_id)
);

create index if not exists user_instagram_accounts_ig_idx
  on public.user_instagram_accounts (ig_user_id);

-- Only the server (service role key) can read / write this table
alter table public.user_instagram_accounts enable row level security;

-- Faster premium-first queue (only if the Instagram accounts table exists)
do $$
begin
  if to_regclass('public.instagram_accounts') is not null then
    execute 'create index if not exists instagram_accounts_premium_idx on public.instagram_accounts (premium_until)';
  end if;
end $$;

-- Refresh the API so the new table works right away
notify pgrst, 'reload schema';
