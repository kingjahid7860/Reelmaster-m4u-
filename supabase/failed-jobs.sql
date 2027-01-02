-- =====================================================================
-- Reelmaster m4u — FAILED JOBS DATABASE
-- Run this in your THIRD (new) Supabase project → SQL Editor → paste ALL → Run.
-- This project only stores failed jobs + the Auto-Retry Queue.
-- Safe to run again.
-- =====================================================================

create extension if not exists pgcrypto;

create table if not exists public.failed_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default '',           -- Instagram account id
  job_type text not null check (job_type in ('reel_upload', 'comment_dm')),
  ref_id text not null,                       -- post id / DM log id in the main project
  payload jsonb,
  error_message text,
  retry_count integer not null default 0,
  max_retries integer not null default 3,
  status text not null default 'pending' check (status in ('pending', 'retrying', 'failed_permanently')),
  next_retry_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_type, ref_id)
);

create index if not exists failed_jobs_due_idx on public.failed_jobs (status, next_retry_at);
create index if not exists failed_jobs_user_idx on public.failed_jobs (user_id, status);
create index if not exists failed_jobs_updated_idx on public.failed_jobs (updated_at desc);

-- Only the server (service_role key) may read / write
alter table public.failed_jobs enable row level security;
revoke all on public.failed_jobs from anon, authenticated;
grant usage on schema public to service_role;
grant all on public.failed_jobs to service_role;

notify pgrst, 'reload schema';
