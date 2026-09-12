import {
  investigateRedirect,
  printRedirectReport,
} from "./inspector/investigateRedirect.js";

async function main(): Promise<void> {
  const inputUrl = process.argv[2];
  if (!inputUrl) {
    console.error('Usage: npm run investigate -- "https://..."');
    process.exitCode = 1;
    return;
  }

  console.log(`Investigating redirects for: ${inputUrl}`);
  const { analysis } = await investigateRedirect(inputUrl);
  printRedirectReport(analysis);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
