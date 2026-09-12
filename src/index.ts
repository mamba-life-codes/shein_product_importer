import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { SheinClient, SheinClientError } from "./shein/SheinClient.js";
import {
  SheinParseError,
  SheinProductParser,
} from "./shein/SheinProductParser.js";
import type { ExtractionResult, SheinProduct } from "./types/Product.js";

function formatPrice(value: number | null, currency: string | null): string {
  if (value === null) {
    return "n/a";
  }
  const amount = value.toFixed(2);
  return currency ? `${currency} ${amount}` : amount;
}

function printProduct(index: number, product: SheinProduct): void {
  console.log(`\n${index}. ${product.name}`);
  console.log(`   ID: ${product.id}`);
  console.log(
    `   Original: ${formatPrice(product.originalPrice, product.currency)}`,
  );
  console.log(`   Sale: ${formatPrice(product.salePrice, product.currency)}`);
  console.log(
    `   Attributes: ${product.attributes.length ? product.attributes.join(" / ") : "(none)"}`,
  );
  console.log(
    `   Variants: ${product.variants.length}`,
  );
  console.log(
    `   Sizes: ${product.sizes.length ? product.sizes.join(", ") : "(none)"}`,
  );
  console.log(
    `   Colors: ${product.colors.length ? product.colors.join(", ") : "(none)"}`,
  );
  console.log(
    `   Images (${product.images.length}): ${product.images.join(" | ") || product.primaryImage || "(none)"}`,
  );
}

function printSummary(result: ExtractionResult): void {
  console.log("SHEIN PRODUCT EXTRACTION");
  console.log("");
  console.log("Source:");
  console.log("SHEIN");
  console.log("");
  console.log("Products found:");
  console.log(String(result.totalProducts));
  console.log("");
  console.log("Available:");
  console.log(String(result.availableProducts));
  console.log("");
  console.log("Unavailable:");
  console.log(String(result.unavailableProducts));

  result.products.forEach((product, index) => {
    printProduct(index + 1, product);
  });
}

async function main(): Promise<void> {
  const inputUrl = process.argv[2];
  if (!inputUrl) {
    console.error('Usage: npm run extract -- "https://..."');
    process.exitCode = 1;
    return;
  }

  try {
    const client = new SheinClient();
    const fetched = await client.fetchCartShareResponse(inputUrl);
    const parser = new SheinProductParser();
    const result = parser.parse(fetched.raw, fetched.sourceUrl);

    if (result.totalProducts === 0) {
      throw new SheinParseError(
        "empty_product_list",
        "Extraction produced zero products. The cart-share response may be empty or unparsable.",
      );
    }

    const outputDir = path.resolve(process.cwd(), "output");
    await mkdir(outputDir, { recursive: true });
    const outputPath = path.join(outputDir, "products.json");
    await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");

    printSummary(result);
    console.log(`\nWrote ${outputPath}`);
  } catch (error) {
    if (error instanceof SheinClientError || error instanceof SheinParseError) {
      console.error(`Extraction failed [${error.code}]: ${error.message}`);
    } else {
      console.error(error);
    }
    process.exitCode = 1;
  }
}

main();
