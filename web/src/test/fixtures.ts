import type { CategoryConfig, SheinProduct } from "../types/product";

export const DEFAULT_TEST_CATEGORIES: CategoryConfig[] = [
  { id: "crop", name: "Crop", enabled: true, fee: 700 },
  { id: "jeans", name: "Jeans", enabled: true, fee: 0 },
  { id: "jacket", name: "Jacket", enabled: true, fee: 0 },
  { id: "dress", name: "Dress", enabled: true, fee: 900 },
  { id: "miniskirt", name: "Miniskirt", enabled: true, fee: 0 },
  { id: "shoe", name: "Shoe", enabled: true, fee: 0 },
  { id: "bag", name: "Bag", enabled: true, fee: 700 },
  { id: "scarf", name: "Scarf", enabled: true, fee: 0 },
  { id: "coat", name: "Coat", enabled: true, fee: 0 },
  { id: "cardigan", name: "Cardigan", enabled: true, fee: 0 },
  { id: "others", name: "Others", enabled: true, fee: 400 },
];

export const DEFAULT_TEST_SETTINGS = {
  pricing: { shipmentMultiplier: 130 },
  categories: DEFAULT_TEST_CATEGORIES,
  social: {
    telegramUsername: "@jeremyorder",
    phone1: "0912106382",
    phone2: "14188966",
    availableOnHandText: "👉 Available on hand",
    saleText: "🏷 ON SALE 🔥",
    qualityText: "✨ Premium Quality",
    closingText: "✨ Unleash your inner sparkle ✨",
  },
  tiktokBrand: {
    brandName: "Lee Eva's",
    watermarkEnabled: true,
    logoUrl: null,
    primaryColor: "#1c1917",
    secondaryColor: "#fafaf9",
    fontFamily: "Georgia, 'Times New Roman', serif",
  },
  tiktokFormats: [],
};

export function makeProduct(
  overrides: Partial<SheinProduct> = {},
): SheinProduct {
  return {
    id: "1",
    sku: "SKU1",
    name: "Elegant Women's Dress",
    originalPrice: 30,
    salePrice: 25,
    currency: null,
    attributes: ["Blue", "S"],
    primaryImage: "https://example.com/dress.jpg",
    images: ["https://example.com/dress.jpg"],
    stock: true,
    category: null,
    aiCategory: null,
    aiConfidence: null,
    aiReason: null,
    finalCategory: null,
    landedCost: null,
    calculatedPrice: null,
    sellingPrice: null,
    source: "shein",
    variants: [
      {
        sku: "SKU1",
        attributes: ["Blue", "S"],
        originalPrice: 30,
        salePrice: 25,
        currency: null,
        stock: true,
      },
    ],
    sizes: ["S", "M", "L"],
    colors: ["Blue", "Red"],
    ...overrides,
  };
}
