import type { TikTokBrandSettings, TikTokSlide } from "../types.js";
import { SLIDE_HEIGHT, SLIDE_WIDTH } from "../types.js";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Deterministic HTML for one TikTok slide (1080×1350).
 * Product images are embedded as remote URLs — never AI-redrawn.
 */
export function buildSlideHtml(
  slide: TikTokSlide,
  brand: TikTokBrandSettings,
): string {
  const primary = brand.primaryColor || "#1c1917";
  const secondary = brand.secondaryColor || "#fafaf9";
  const font = brand.fontFamily || "Georgia, 'Times New Roman', serif";
  const brandName = escapeHtml(brand.brandName || "Studio");
  const watermarkEnabled = brand.watermarkEnabled !== false;
  const headline = escapeHtml(slide.headline);
  const sub = escapeHtml(slide.subheadline);
  const label = slide.label ? escapeHtml(slide.label) : "";
  const productImg = slide.productImageUrl
    ? escapeHtml(slide.productImageUrl)
    : "";

  const logo =
    watermarkEnabled && brand.logoUrl
      ? `<img class="logo" src="${escapeHtml(brand.logoUrl)}" alt="" />`
      : "";

  let body = "";
  if (slide.role === "hook" || slide.role === "cta") {
    body = `
      <div class="panel text-panel">
        ${watermarkEnabled ? `<p class="eyebrow">${brandName}</p>` : ""}
        <h1>${headline}</h1>
        <p class="sub">${sub}</p>
      </div>`;
  } else {
    body = `
      <div class="panel product-panel">
        <div class="label-pill">${label || "•"}</div>
        <div class="image-frame">
          ${
            productImg
              ? `<img class="product" src="${productImg}" alt="" />`
              : `<div class="placeholder">No image</div>`
          }
        </div>
        <h2>${headline}</h2>
        <p class="sub">${sub}</p>
        ${watermarkEnabled ? `<p class="brand-foot">${brandName}</p>` : ""}
      </div>`;
  }

  const topBrandMark = watermarkEnabled
    ? `<div class="brand-mark">${brandName}</div>`
    : `<div class="brand-mark"></div>`;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${SLIDE_WIDTH}px;
    height: ${SLIDE_HEIGHT}px;
    overflow: hidden;
    font-family: ${font};
    background: ${secondary};
    color: ${primary};
  }
  .canvas {
    width: ${SLIDE_WIDTH}px;
    height: ${SLIDE_HEIGHT}px;
    background: linear-gradient(165deg, ${secondary} 0%, #ffffff 45%, ${secondary} 100%);
    position: relative;
    padding: 64px;
    display: flex;
    flex-direction: column;
  }
  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 32px;
  }
  .logo { height: 56px; object-fit: contain; }
  .brand-mark {
    font-size: 28px;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    font-weight: 700;
  }
  .panel { flex: 1; display: flex; flex-direction: column; justify-content: center; }
  .text-panel { text-align: center; gap: 28px; }
  .text-panel h1 {
    font-size: 72px;
    line-height: 1.1;
    font-weight: 700;
  }
  .eyebrow {
    font-size: 24px;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    opacity: 0.7;
    margin-bottom: 24px;
  }
  .sub {
    font-size: 32px;
    line-height: 1.35;
    opacity: 0.85;
    margin-top: 16px;
  }
  .product-panel { gap: 28px; }
  .label-pill {
    align-self: flex-start;
    background: ${primary};
    color: ${secondary};
    font-size: 36px;
    font-weight: 700;
    padding: 12px 28px;
    border-radius: 999px;
  }
  .image-frame {
    width: 100%;
    height: 820px;
    border-radius: 36px;
    overflow: hidden;
    background: #e7e5e4;
    border: 4px solid ${primary}22;
  }
  .product {
    width: 100%;
    height: 100%;
    object-fit: contain;
    object-position: center;
  }
  .placeholder {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 36px;
    opacity: 0.5;
  }
  .product-panel h2 {
    font-size: 48px;
    line-height: 1.15;
  }
  .brand-foot {
    margin-top: auto;
    font-size: 22px;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    opacity: 0.55;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="top">
      ${logo}
      ${topBrandMark}
    </div>
    ${body}
  </div>
</body>
</html>`;
}

export type RenderSlideFn = (
  slide: TikTokSlide,
  brand: TikTokBrandSettings,
) => Promise<Buffer>;

/**
 * Playwright HTML → PNG renderer.
 * Uses existing Playwright Chromium dependency.
 */
export async function renderSlideToPng(
  slide: TikTokSlide,
  brand: TikTokBrandSettings,
): Promise<Buffer> {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: SLIDE_WIDTH, height: SLIDE_HEIGHT },
      deviceScaleFactor: 1,
    });
    await page.setContent(buildSlideHtml(slide, brand), {
      waitUntil: "networkidle",
      timeout: 45_000,
    });
    const buffer = await page.screenshot({
      type: "png",
      clip: { x: 0, y: 0, width: SLIDE_WIDTH, height: SLIDE_HEIGHT },
    });
    return Buffer.from(buffer);
  } finally {
    await browser.close();
  }
}

export async function renderAllSlides(input: {
  slides: TikTokSlide[];
  brand: TikTokBrandSettings;
  renderFn?: RenderSlideFn;
}): Promise<{ slideId: string; png: Buffer }[]> {
  const render = input.renderFn ?? renderSlideToPng;
  const out: { slideId: string; png: Buffer }[] = [];
  for (const slide of input.slides) {
    const png = await render(slide, input.brand);
    out.push({ slideId: slide.id, png });
  }
  return out;
}
