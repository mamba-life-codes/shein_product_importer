import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  CategorySettingsService,
  DEFAULT_CATEGORIES,
  PricingSettingsService,
  resetCategorySettingsService,
  resetPricingSettingsService,
} from "../src/settings/index.js";
import { buildClassificationPrompt } from "../src/ai/prompt.js";
import { createClassificationResultSchema } from "../src/ai/schemas.js";

beforeEach(() => {
  resetCategorySettingsService(DEFAULT_CATEGORIES);
  resetPricingSettingsService({ shipmentMultiplier: 130 });
});

describe("CategorySettingsService", () => {
  it("exposes default categories including new ones with fee 0", () => {
    const service = new CategorySettingsService();
    const jeans = service.getById("jeans");
    assert.ok(jeans);
    assert.equal(jeans.fee, 0);
    assert.equal(service.getById("dress")?.fee, 900);
    assert.equal(service.getById("complete"), undefined);
  });

  it("add / update / disable category", () => {
    const service = new CategorySettingsService();
    const blazer = service.add({ name: "Blazer", fee: 500 });
    assert.equal(blazer.id, "blazer");
    assert.ok(service.getEnabled().some((c) => c.id === "blazer"));
    service.update("blazer", { enabled: false, fee: 600 });
    assert.equal(service.getById("blazer")?.enabled, false);
    assert.equal(service.getById("blazer")?.fee, 600);
    assert.equal(
      service.getEnabled().some((c) => c.id === "blazer"),
      false,
    );
  });

  it("blocks delete when category is assigned", () => {
    const service = new CategorySettingsService();
    assert.throws(
      () => service.remove("dress", ["dress", "crop"]),
      /assigned/,
    );
    service.remove("jeans", ["dress"]);
    assert.equal(service.getById("jeans"), undefined);
  });
});

describe("PricingSettingsService", () => {
  it("defaults shipmentMultiplier to 130", () => {
    const service = new PricingSettingsService();
    assert.equal(service.get().shipmentMultiplier, 130);
  });

  it("updates shipmentMultiplier", () => {
    const service = new PricingSettingsService();
    service.update({ shipmentMultiplier: 140 });
    assert.equal(service.get().shipmentMultiplier, 140);
  });
});

describe("dynamic AI category list", () => {
  it("prompt includes enabled category names only", () => {
    const service = new CategorySettingsService();
    service.update("jeans", { enabled: false });
    service.add({ name: "Blazer", fee: 0 });
    const prompt = buildClassificationPrompt(service.getEnabled());
    assert.match(prompt, /Blazer/);
    assert.match(prompt, /Dress/);
    assert.doesNotMatch(prompt, /\nJeans\n/);
  });

  it("schema rejects disabled category names", () => {
    const enabled = DEFAULT_CATEGORIES.filter((c) => c.id !== "jeans");
    const schema = createClassificationResultSchema(
      enabled.map((c) => c.name),
    );
    assert.equal(
      schema.safeParse({
        category: "Jeans",
        confidence: 0.9,
        reason: "denim",
      }).success,
      false,
    );
    assert.equal(
      schema.safeParse({
        category: "Dress",
        confidence: 0.9,
        reason: "dress",
      }).success,
      true,
    );
  });
});
