import {
  captureCartShareLanding,
  printCartShareReport,
} from "./inspector/captureCartShare.js";

async function main(): Promise<void> {
  const inputUrl = process.argv[2];
  if (!inputUrl) {
    console.error('Usage: npm run capture-cart-share -- "https://..."');
    process.exitCode = 1;
    return;
  }

  console.log(`Capturing mobile cart-share landing for: ${inputUrl}`);
  const { analysis } = await captureCartShareLanding(inputUrl);
  printCartShareReport(analysis);

  if (!analysis.endpointObserved) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
