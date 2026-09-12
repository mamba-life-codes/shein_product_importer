# SHEIN Product Importer — Sprint 0 (URL Inspector)

Small Node.js / TypeScript proof-of-concept that opens a **public** SHEIN shared board/cart URL with Playwright and reports what product-related signals are present in the page.

This sprint does **not** scrape products for import, bypass CAPTCHA/anti-bot protections, authenticate, or build UI / Supabase / OpenAI / Telegram.

## Install

Requires Node.js 20+.

```bash
cd shein-product-importer
npm install
npx playwright install chromium
```

## Run

Extract products from a public shared-cart URL:

```bash
npm run extract -- "https://onelink.shein.com/47/5yqq6rklt7js?shc=2_RSoxnSX30Fo"
```

Writes `./output/products.json`.

Inspect page signals:

```bash
npm run inspect -- "PASTE_PUBLIC_SHEIN_URL_HERE"
```

Investigate redirect / resolution (desktop + mobile):

```bash
npm run investigate -- "PASTE_PUBLIC_SHEIN_URL_HERE"
```

TypeScript / tests:

```bash
npm run typecheck
npm test
```

## What the inspector does

1. Validates that the argument is an `http(s)` URL whose host looks like SHEIN.
2. Opens the URL in Playwright Chromium (default browser behavior only).
3. Waits for normal page load (`domcontentloaded`, then best-effort `networkidle`).
4. Saves:
   - `./debug/page.html` — full page HTML
   - `./debug/inspection.json` — structured findings
5. Heuristically searches (no invented production selectors / no product parsing) for signals in:
   - visible text and links
   - JSON-LD
   - script tags / embedded JSON state
   - meta tags
   - the final URL
6. If CAPTCHA or other access blocks appear, it **reports** `status: "blocked"` and stops. It does not circumvent restrictions.

## Output shape (`./debug/inspection.json`)

```json
{
  "finalUrl": "...",
  "title": "...",
  "status": "ok | blocked | error | invalid_url | timeout",
  "productIndicators": [],
  "imageIndicators": [],
  "priceIndicators": [],
  "sizeIndicators": [],
  "scriptsFound": [],
  "embeddedJsonFound": []
}
```

Additional fields (`inputUrl`, `notes`, `inspectedAt`) are included for debugging.

## What information was discovered

Live run against:

`https://onelink.shein.com/47/5yqq6rklt7js?shc=2_RSoxnSX30Fo`

| Signal | Result |
| --- | --- |
| Page reachable without block? | Yes — HTTP 200, `status: "ok"` (no CAPTCHA reported) |
| Final URL after redirect | `https://www.shein.com/?url_from=GM75265065440` (**SHEIN homepage**, not a shared board/cart page) |
| Page title | `Women's Clothing \| Fashion Clothes for Men, Women & Kids Online \| SHEIN` |
| Product IDs / product URLs | Many `goods_id` / `goodsId` values appear in homepage script HTML — these look like **site catalog / homepage recommendations**, not a resolved shared-list payload |
| Images | Many `img.ltwebstatic.com` CDN image URLs on the homepage |
| Prices | Visible homepage price-like amounts (e.g. `$7.60`, `$10.90`) — again homepage merchandising, not proven share-list items |
| Sizes | Only weak clothing-size tokens (`S`, `M`, `L`) in script text — not structured per-product size lists |
| JSON-LD / embedded state | One JSON-LD `OnlineStore` schema for SHEIN site-wide; no share-board product JSON found for `shc=2_RSoxnSX30Fo` |

**Sprint 0 conclusion (desktop inspect):** the OneLink opens publicly and is not blocked, but a default desktop Playwright load lands on the homepage, not a shared cart document. Homepage product signals are **not** evidence that the shared list is readable that way.

Artifacts: `./debug/inspection.json`, `./debug/page.html`.

## Redirect investigation (follow-up)

Command: `npm run investigate -- "<url>"`

Artifacts:

- `./debug/navigation-chain.json`
- `./debug/network-summary.json`
- `./debug/redirect-analysis.json`

Observed for the same OneLink:

| Finding | Result |
| --- | --- |
| HTTP 3xx? | **No** — OneLink and hop documents returned **200** |
| Redirect mechanism | **JavaScript** (`window.location` / `location.href`) |
| Intermediate hop | `https://api-shein.shein.com/h5/sharejump/appjump?...` (observed) |
| Desktop final | `https://www.shein.com/?url_from=GM75265065440` |
| Mobile final | `https://m.shein.com/cart/share/landing?shc=2_RSoxnSX30Fo&group_id=835216485&...&cart_share=1` |
| `5yqq6rklt7js` after nav | On OneLink HTML + sharejump URL; **not** on desktop final homepage HTML |
| `GM75265065440` / `url_from` | Yes (deeplink payload, sharejump query, final URLs) |
| Share-related request observed | Mobile **POST** `https://m.shein.com/bff-api/order/cart/share/landing` (observed, not guessed) |

Desktop and mobile **behave differently**. Mobile reaches a cart-share landing page; desktop falls through to the marketing homepage.

## Image inspection

```bash
npm run inspect-images -- --fixture --probe-gallery
# or live:
npm run inspect-images -- "https://onelink.shein.com/47/5yqq6rklt7js?shc=2_RSoxnSX30Fo"
```

Writes:

- `debug/image-inspection.json`
- `output/product-images.json`

Pure selection helper: `src/images/selectProductImages.ts`

Reproduces the **observed** mobile `POST /bff-api/order/cart/share/landing` and saves:

- `./debug/cart-share-request.json` (no cookies/auth)
- `./debug/cart-share-response.json`
- `./debug/cart-share-analysis.json`

### Observed response fields (this share)

| Need | Present? | Path example |
| --- | --- | --- |
| Product id | Yes | `info.normalProducts[n].goods_id` |
| Name | Yes | `info.normalProducts[n].goods_name` |
| Original/list price | Yes | `info.normalProducts[n].retailPrice.amount` |
| Sale price | Yes | `info.normalProducts[n].salePrice.amount` |
| Currency | Via symbol | `…salePrice.amountWithSymbol` (e.g. `$1.86`) — no separate currency code field seen |
| Variant/size attrs | Partial | `info.normalProducts[n].goodsAttr` (color/size text, not a size list) |
| Image | Yes (primary) | `info.normalProducts[n].goods_img` (often 1 primary image; gallery may need another step later) |
| SKU | Yes | `info.normalProducts[n].sku_code` |

This sprint stops at raw inspection — no extractor / ImporterProduct model yet.

## Automatic workflow + settings (V0.6)

After import, each product is automatically:

1. Classified by Gemini using the **enabled** category list from Settings
2. Priced as **landed cost** = `(SHEIN salePrice × shipmentMultiplier) + categoryFee` (default multiplier **130**)
3. Given Telegram-ready social content (**no prices** in captions)

Users still approve/reject, can change category (recalculates landed cost), edit/regenerate captions, then post to Telegram.

Settings (persisted in V0.8 via Supabase): shipment multiplier + category name/fee/enabled. Open **Settings** in the UI.

**Terminology:** `salePrice` = SHEIN source price; `landedCost` = internal cost; `sellingPrice` is not implemented yet (`null`).

## Product dashboard (V0.7)

After you **Approve** products on Import, open **Dashboard** to:

- Filter by status (All / Approved / Published / Unpublished) and Settings categories
- Search by name or SKU
- Select visible products (Select All is filter-scoped) and **Publish Selected**
- Edit caption/title, Regenerate content, change Final Category (recalculates landed cost)
- Publish with existing Telegram single/multi-image behavior

Rejected products stay out of the default dashboard. Published products remain visible with **Published ✓**.

## Persistence (V0.8)

Products and settings are stored via a **repository layer** backed by Supabase PostgreSQL (service role on the Express server only). The browser never talks to Supabase.

- Import upserts by `source` + `source_product_id` (SHEIN `goods_id`) without wiping approval, edited content, or published state
- Dashboard / refresh / backend restart keep products and settings
- Without `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`, the API uses in-memory repositories (tests / local fallback)

Setup: see [`supabase/README.md`](./supabase/README.md) and run `supabase/migrations/001_v08_persistence.sql`.

## Local AI with Ollama (V0.9 / V0.9.1)

You can run classification + social content **without Gemini** by using a local Ollama model.

Recommended model: **`gemma3:4b`** (vision-capable; uses product image when fetchable, otherwise text/metadata).

```bash
# 1. Install Ollama from https://ollama.com
# 2. Start the Ollama app/daemon
# 3. Pull the model
ollama pull gemma3:4b
```

Configure `.env` (server-only — never `VITE_*`):

```bash
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=gemma3:4b
```

Then:

```bash
npm run server
curl http://localhost:3001/api/health
# expect: "aiProvider":"ollama", "aiModel":"gemma3:4b"
```

Import a SHEIN shared cart in the UI — auto-classify + content generation use Ollama. There is **no silent fallback to Gemini** when `AI_PROVIDER=ollama` (avoids surprise cloud token use).

To use Gemini again:

```bash
AI_PROVIDER=gemini
GEMINI_API_KEY=...
```

## Polished Telegram posts (V0.10)

AI writes only a short marketing **description**. The app assembles the final caption via `SocialPostBuilder` (category emoji, sizes/colors, contact lines, branding templates).

Configure contacts/templates in **Settings → Social / Telegram Content** (persisted in Supabase `social_content_settings` after running `002_v10_social_content_settings.sql`).

Defaults include `@jeremyorder` and the two phone numbers. Prices / landed cost never appear in captions.

## Telegram publishing (V0.4 / V0.5)

Posts use a **Telegram Bot** (not a personal user account). Credentials stay on the Express server only.

### Setup

1. Open Telegram and talk to [@BotFather](https://t.me/BotFather).
2. Create a bot (`/newbot`) and copy the **bot token**.
3. Create (or open) your target **channel**.
4. Add the bot to the channel as an **administrator** with permission to **post messages**.
5. Get the channel id:
   - Public channels: `@your_channel_username`
   - Private channels: numeric id like `-100xxxxxxxxxx` (forward a channel message to `@userinfobot` / similar, or inspect Bot API updates)
6. Put values in `.env` (never commit real secrets):

```bash
TELEGRAM_BOT_TOKEN=123456:ABC...
TELEGRAM_CHANNEL_ID=@your_channel_or_-100...
```

7. Restart the backend: `npm run server`

### Notes

- **1 image** → `sendPhoto` with the SHEIN CDN image URL + the **exact** edited caption.
- **2–10 images** → `sendMediaGroup` (album); caption is attached to the **first** photo only. Extra images beyond 10 are truncated after dedupe.
- Telegram photo captions are limited to **1024** characters.
- The SHEIN extractor often only provides `images: [primaryImage]` today; multi-image posting works when `images[]` already contains more URLs (no crawler bypass).
- If Telegram rejects a SHEIN CDN URL (`failed to get HTTP URL content`), the API reports that error — no image proxy/downloader is built yet.
- Do **not** use `VITE_TELEGRAM_*` variables.

## Instagram publishing (V0.11)

Posts use the **Instagram Graph API** (Instagram Professional / Business account linked to a Facebook Page). Credentials stay on the Express server only.

### Setup

1. Create or use an **Instagram Professional** account (Business or Creator).
2. Link it to a **Facebook Page**.
3. In [Meta for Developers](https://developers.facebook.com/), create an app with **Instagram Graph API** / content publishing permissions.
4. Obtain a long-lived **Page access token** that can publish to the IG user, with permissions such as:
   - `instagram_basic`
   - `instagram_content_publish`
   - `pages_show_list` / `pages_read_engagement` as required by Meta for your app type
5. Resolve the **Instagram Business Account ID** (IG User ID), e.g. via Graph API:
   `GET /{page-id}?fields=instagram_business_account`
6. Put values in `.env` (never commit real secrets):

```bash
INSTAGRAM_ACCESS_TOKEN=EAA...
INSTAGRAM_BUSINESS_ACCOUNT_ID=1784140...
# Optional
# INSTAGRAM_GRAPH_API_VERSION=v21.0
```

7. Run the V0.11 migration in Supabase SQL Editor:

```text
supabase/migrations/003_v11_instagram_publishing.sql
```

8. Restart the backend: `npm run server`

### Behavior

- **1 image** → create media container → publish (single photo).
- **2–10 images** → Instagram **carousel** (`media_type=CAROUSEL`).
- Uses the **exact** user-edited caption from the dashboard (no AI regeneration).
- Caption limit: **2200** characters (validation error if longer — no silent truncate).
- Only **approved** products can publish (enforced on the server).
- Instagram state is **independent** from Telegram (`instagramPublished`, `instagramPostingStatus`, etc.).
- Public SHEIN CDN image URLs are passed to Meta as-is. If Meta cannot fetch them, the API returns a clear error (no image proxy yet).
- Do **not** use `VITE_INSTAGRAM_*` variables.

### API

```http
POST /api/instagram/publish
GET  /api/instagram/status
```

`GET /api/instagram/status` returns connection status and a masked business account id hint — never the access token.

## TikTok Content Studio (V0.12)

Create branded TikTok-style photo/carousel concepts from **approved** products. This version does **not** publish to TikTok.

### What it does

1. Select approved products in **TikTok Studio**
2. Choose **AI Choose** or a fixed format (`This or That`, `Top 3`, …)
3. AI returns a creative concept (`format`, `hook`, `description`, `cta`) via the existing `AI_PROVIDER` (Gemini or Ollama)
4. A deterministic HTML/CSS + Playwright renderer builds **1080×1350** slides using real product images
5. Edit text, regenerate, save to Supabase, download a ZIP of PNGs for manual posting

### Setup

1. Run migration:

```text
supabase/migrations/004_v12_tiktok_content.sql
```

2. Ensure Chromium is installed (`npm install` runs `playwright install chromium`).
3. Configure branding in **Settings → TikTok Branding** (or defaults).
4. Restart the backend.

Rendered assets are stored in the Supabase Storage bucket `tiktok-content` (or local `data/tiktok-renders/` in memory mode).

### APIs

```http
GET    /api/tiktok/formats
POST   /api/tiktok/content/generate
POST   /api/tiktok/content/render
GET    /api/tiktok/content
GET    /api/tiktok/content/:id
PATCH  /api/tiktok/content/:id
DELETE /api/tiktok/content/:id
GET    /api/tiktok/content/:id/export.zip
```

TikTok Content Posting API is intentionally not implemented in V0.12.

### V0.12.1 branding & retailer cleanup

- Default TikTok brand name: **Lee Eva's** (configurable in Settings → TikTok Branding)
- Watermark can be toggled on/off (`watermarkEnabled`)
- Product images render with `object-fit: contain` (no cropping)
- TikTok AI prompts + post-checks strip SHEIN seller/storefront names (e.g. Rafferiza) from marketing copy
- Migration: `supabase/migrations/005_v12_1_tiktok_branding.sql`

### V0.12.2 product title normalization

Raw SHEIN titles are normalized before TikTok AI calls via `src/products/ProductTitleNormalizer.ts`:

```text
RAW → normalizeProductTitle → buildCleanProductForAi → Gemini/Ollama
                                              ↓
                                    retailerProtection scrub (safety net)
```

AI receives `{ id, cleanName, category, sizes, colors, attributes }` — not the raw seller-prefixed title.
