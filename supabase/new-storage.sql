-- =====================================================================
-- Run this ONLY in the NEW Supabase project (the one used for videos).
-- Supabase → NEW project → SQL Editor → paste → Run.
-- It creates the public "reels" bucket. No tables are needed here.
-- =====================================================================
insert into storage.buckets (id, name, public)
values ('reels', 'reels', true)
on conflict (id) do update set public = true;
