-- V0.10 social / Telegram branding settings (single logical row)

create table if not exists public.social_content_settings (
  id text primary key default 'default',
  telegram_username text not null default '@jeremyorder',
  phone1 text not null default '0912106382',
  phone2 text not null default '14188966',
  available_on_hand_text text not null default '👉 Available on hand',
  sale_text text not null default '🏷 ON SALE 🔥',
  quality_text text not null default '✨ Premium Quality',
  closing_text text not null default '✨ Unleash your inner sparkle ✨',
  updated_at timestamptz not null default now()
);
