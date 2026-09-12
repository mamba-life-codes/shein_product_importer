import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertResetAllowed } from "../scripts/resetDatabase.js";

describe("db:reset safety guards", () => {
  it("blocks production", () => {
    assert.throws(
      () =>
        assertResetAllowed({
          NODE_ENV: "production",
          RESET_DATABASE_CONFIRM: "YES",
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "service-role",
        }),
      /NODE_ENV=production/,
    );
  });

  it("requires explicit confirmation", () => {
    assert.throws(
      () =>
        assertResetAllowed({
          NODE_ENV: "development",
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "service-role",
        }),
      /RESET_DATABASE_CONFIRM=YES/,
    );
  });

  it("requires Supabase env", () => {
    assert.throws(
      () =>
        assertResetAllowed({
          NODE_ENV: "development",
          RESET_DATABASE_CONFIRM: "YES",
        }),
      /SUPABASE_URL/,
    );
  });

  it("allows reset when confirm + supabase env are set", () => {
    assert.doesNotThrow(() =>
      assertResetAllowed({
        NODE_ENV: "development",
        RESET_DATABASE_CONFIRM: "YES",
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role",
      }),
    );
  });
});
