-- V0.11 Instagram publishing state (independent from Telegram)

alter table public.products
  add column if not exists instagram_published boolean not null default false;

alter table public.products
  add column if not exists instagram_posting_status text not null default 'idle';

alter table public.products
  drop constraint if exists products_instagram_posting_status_check;

alter table public.products
  add constraint products_instagram_posting_status_check
  check (instagram_posting_status in ('idle', 'posting', 'published', 'failed'));

alter table public.products
  add column if not exists instagram_media_id text;

alter table public.products
  add column if not exists instagram_published_at timestamptz;

alter table public.products
  add column if not exists instagram_error text;

create index if not exists products_instagram_published_idx
  on public.products (instagram_published);
