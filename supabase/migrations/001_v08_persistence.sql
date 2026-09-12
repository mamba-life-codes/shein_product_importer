-- V0.8 persistence schema for SHEIN product importer
-- Run in Supabase SQL editor (or via supabase db push).

create extension if not exists "pgcrypto";

-- Categories (settings)
create table if not exists public.categories (
  id text primary key,
  name text not null unique,
  enabled boolean not null default true,
  fee numeric not null default 0 check (fee >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Pricing settings (single logical row)
create table if not exists public.pricing_settings (
  id text primary key default 'default',
  shipment_multiplier numeric not null default 130 check (shipment_multiplier > 0),
  updated_at timestamptz not null default now()
);

-- Products (id = SHEIN goods_id / source_product_id for stable frontend keys)
create table if not exists public.products (
  id text primary key,
  source text not null default 'shein',
  source_product_id text not null,
  sku text,
  name text not null,

  original_price numeric,
  sale_price numeric,
  currency text,

  ai_category text,
  ai_confidence numeric,
  ai_reason text,
  final_category text references public.categories(id) on delete set null,

  sizes text[] not null default '{}',
  colors text[] not null default '{}',
  attributes text[] not null default '{}',
  stock boolean,

  primary_image text,

  landed_cost numeric,
  selling_price numeric,

  approval_status text not null default 'pending'
    check (approval_status in ('pending', 'approved', 'rejected')),
  published boolean not null default false,
  posting_status text not null default 'not_posted'
    check (posting_status in ('not_posted', 'posting', 'posted', 'failed')),

  generated_title text,
  generated_body text,
  generated_caption text,
  edited_title text,
  edited_body text,
  edited_caption text,

  telegram_message_id bigint,
  telegram_message_ids bigint[],
  telegram_media_group_id text,
  telegram_chat_id text,

  source_url text,
  extracted_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (source, source_product_id)
);

create index if not exists products_approval_status_idx
  on public.products (approval_status);
create index if not exists products_published_idx
  on public.products (published);
create index if not exists products_final_category_idx
  on public.products (final_category);

-- Variants
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  sku text,
  attributes text[] not null default '{}',
  original_price numeric,
  sale_price numeric,
  currency text,
  stock boolean,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists product_variants_product_id_idx
  on public.product_variants (product_id);

-- Images (ordered)
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  url text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists product_images_product_id_idx
  on public.product_images (product_id);

-- Lightweight lifecycle events (future analytics)
create table if not exists public.product_events (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  event_type text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists product_events_product_id_idx
  on public.product_events (product_id);
create index if not exists product_events_type_idx
  on public.product_events (event_type);
