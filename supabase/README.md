# V0.8 — Supabase Persistence Setup

This project persists products and settings in Supabase PostgreSQL via a server-side repository layer. The React frontend never talks to Supabase directly.

## 1. Create a Supabase project

1. Open [https://supabase.com](https://supabase.com) and create a project.
2. Wait until the database is ready.

## 2. Run the migration

1. In the Supabase dashboard, open **SQL Editor**.
2. Paste and run the contents of:

```text
supabase/migrations/001_v08_persistence.sql
```

3. Confirm tables exist:

- `products`
- `product_variants`
- `product_images`
- `categories`
- `pricing_settings`
- `product_events`

4. For Instagram publishing (V0.11), also run:

```text
supabase/migrations/003_v11_instagram_publishing.sql
```

5. For TikTok Content Studio (V0.12), also run:

```text
supabase/migrations/004_v12_tiktok_content.sql
```

6. For TikTok branding / workflow (V0.12.1–V0.13), also run in order if not already applied:

```text
supabase/migrations/005_v12_1_tiktok_branding.sql
supabase/migrations/006_v13_tiktok_workflow.sql
```

7. For TikTok Content Planner (V0.14), also run:

```text
supabase/migrations/007_v14_tiktok_content_planner.sql
```

This creates `tiktok_content_plans` and adds `plan_id` / `plan_item_id` on `tiktok_contents`.  
Without this migration, Content Planner shows: *Could not find the table 'public.tiktok_content_plans'*.

8. For product media caching (V0.15), also run:

```text
supabase/migrations/008_v15_media_assets.sql
```

This creates `product_media_assets` and the public `product-media` storage bucket.

## 3. Environment variables (server only)

Copy `.env.example` to `.env` (if needed) and set:

```bash
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

Also keep existing keys:

```bash
GEMINI_API_KEY=
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHANNEL_ID=
INSTAGRAM_ACCESS_TOKEN=
INSTAGRAM_BUSINESS_ACCOUNT_ID=
PORT=3001
```

**Security**

- Use the **service role** key on the Express server only.
- Never add `VITE_SUPABASE_SERVICE_ROLE_KEY`.
- Never import `src/db/supabaseClient.ts` from the Vite/React app.

## 4. Start the backend

```bash
npm run server
```

On startup you should see:

```text
Persistence mode: supabase
SHEIN importer API listening on http://localhost:3001
```

If `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are missing, the server falls back to in-memory persistence for local/dev/tests:

```text
Persistence mode: memory
```

## 5. Verify connection

```bash
curl http://localhost:3001/api/health
```

Expected:

```json
{ "ok": true, "persistence": "supabase" }
```

Then:

```bash
curl http://localhost:3001/api/products
curl http://localhost:3001/api/settings
```

Settings should include the default categories (Crop, Jeans, …, Others) after first boot.

## 6. Frontend

```bash
npm run dev:web
```

Import → classify/content → approve → dashboard → publish as before. Refresh the browser and restart the API; products and settings should remain when using Supabase.
