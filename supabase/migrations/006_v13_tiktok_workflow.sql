-- V0.13 TikTok Content Studio workflow statuses

-- Expand status check constraint
alter table public.tiktok_contents
  drop constraint if exists tiktok_contents_status_check;

alter table public.tiktok_contents
  add constraint tiktok_contents_status_check
  check (status in ('draft', 'ready', 'exported', 'posted', 'archived'));

alter table public.tiktok_contents
  add column if not exists exported_at timestamptz;

alter table public.tiktok_contents
  add column if not exists posted_at timestamptz;

alter table public.tiktok_contents
  add column if not exists tone text not null default 'trendy';

create index if not exists tiktok_contents_status_idx
  on public.tiktok_contents (status);
