-- V0.12 TikTok Content Studio

create table if not exists public.tiktok_contents (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'draft'
    check (status in ('draft', 'ready')),
  format text not null,
  product_ids text[] not null default '{}',
  products_snapshot jsonb not null default '[]'::jsonb,
  concept jsonb not null default '{}'::jsonb,
  hook text not null default '',
  description text not null default '',
  cta text not null default '',
  slides jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tiktok_contents_created_at_idx
  on public.tiktok_contents (created_at desc);

create index if not exists tiktok_contents_format_idx
  on public.tiktok_contents (format);

create table if not exists public.tiktok_brand_settings (
  id integer primary key check (id = 1),
  brand_name text not null default 'Jeremy Order',
  logo_url text,
  primary_color text not null default '#1c1917',
  secondary_color text not null default '#fafaf9',
  font_family text not null default 'Georgia, ''Times New Roman'', serif',
  updated_at timestamptz not null default now()
);

insert into public.tiktok_brand_settings (id)
values (1)
on conflict (id) do nothing;

-- Public storage bucket for rendered TikTok slides (service role uploads)
insert into storage.buckets (id, name, public)
values ('tiktok-content', 'tiktok-content', true)
on conflict (id) do nothing;
