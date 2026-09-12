import { inspectUrl } from "./inspector/inspectUrl.js";

async function main(): Promise<void> {
  const inputUrl = process.argv[2];

  if (!inputUrl) {
    console.error('Usage: npm run inspect -- "https://..."');
    process.exitCode = 1;
    return;
  }

  console.log(`Inspecting: ${inputUrl}`);
  const result = await inspectUrl(inputUrl);

  console.log("\n=== Inspection summary ===");
  console.log(`status: ${result.status}`);
  console.log(`finalUrl: ${result.finalUrl || "(none)"}`);
  console.log(`title: ${result.title || "(none)"}`);
  console.log(`productIndicators: ${result.productIndicators.length}`);
  console.log(`imageIndicators: ${result.imageIndicators.length}`);
  console.log(`priceIndicators: ${result.priceIndicators.length}`);
  console.log(`sizeIndicators: ${result.sizeIndicators.length}`);
  console.log(`scriptsFound: ${result.scriptsFound.length}`);
  console.log(`embeddedJsonFound: ${result.embeddedJsonFound.length}`);

  if (result.notes.length > 0) {
    console.log("\nnotes:");
    for (const note of result.notes) {
      console.log(`- ${note}`);
    }
  }

  console.log("\nWrote ./debug/inspection.json");
  console.log("Wrote ./debug/page.html");

  if (result.status === "invalid_url" || result.status === "error") {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
