import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import {
  bootstrapPersistence,
  createRepositories,
} from "../src/repositories/createRepositories.js";

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  console.log("Service key prefix:", `${key.slice(0, 12)}...`);

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { error } = await client.from("categories").select("id").limit(1);
  if (error) {
    console.error("Supabase client query failed:", error.message);
    process.exit(1);
  }
  console.log("Client query OK");

  const repos = createRepositories("supabase");
  await bootstrapPersistence(repos);
  const cats = await repos.categories.list();
  const pricing = await repos.pricing.get();
  console.log("Bootstrap OK");
  console.log("Categories:", cats.length);
  console.log("shipmentMultiplier:", pricing.shipmentMultiplier);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
