-- V0.12.1 TikTok branding watermark + Lee Eva's default

alter table public.tiktok_brand_settings
  add column if not exists watermark_enabled boolean not null default true;

-- Migrate only the previous V0.12 placeholder default; keep custom brands.
update public.tiktok_brand_settings
set brand_name = 'Lee Eva''s'
where id = 1
  and brand_name in ('Jeremy Order', 'jeremybrand', 'JeremyBrand');

alter table public.tiktok_brand_settings
  alter column brand_name set default 'Lee Eva''s';
