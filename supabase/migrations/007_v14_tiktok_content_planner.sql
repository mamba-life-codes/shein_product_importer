-- V0.14 TikTok Content Planner

create table if not exists public.tiktok_content_plans (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'draft'
    check (status in ('draft', 'generating', 'ready', 'archived')),
  requested_post_count integer not null default 3
    check (requested_post_count between 3 and 5),
  selected_product_ids text[] not null default '{}',
  posts jsonb not null default '[]'::jsonb,
  ai_provider text not null default 'gemini',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists tiktok_content_plans_created_at_idx
  on public.tiktok_content_plans (created_at desc);

create index if not exists tiktok_content_plans_status_idx
  on public.tiktok_content_plans (status);

alter table public.tiktok_contents
  add column if not exists plan_id uuid references public.tiktok_content_plans(id) on delete set null;

alter table public.tiktok_contents
  add column if not exists plan_item_id text;

create index if not exists tiktok_contents_plan_id_idx
  on public.tiktok_contents (plan_id);
