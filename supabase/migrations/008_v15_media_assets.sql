-- V0.15 Product media assets (stable cached images for social publishing)

create table if not exists public.product_media_assets (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  source_url text not null,
  storage_path text,
  public_url text,
  content_type text,
  width integer,
  height integer,
  file_size integer,
  sha256 text,
  position integer not null default 0,
  status text not null default 'pending'
    check (status in ('pending', 'ready', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, source_url)
);

create index if not exists product_media_assets_product_id_idx
  on public.product_media_assets (product_id);

create index if not exists product_media_assets_sha256_idx
  on public.product_media_assets (sha256)
  where sha256 is not null;

create index if not exists product_media_assets_status_idx
  on public.product_media_assets (status);

-- Public bucket for cached product images (service role uploads)
insert into storage.buckets (id, name, public)
values ('product-media', 'product-media', true)
on conflict (id) do nothing;
