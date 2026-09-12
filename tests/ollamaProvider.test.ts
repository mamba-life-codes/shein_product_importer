import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  createClassifier,
  createContentGenerator,
  DEFAULT_OLLAMA_MODEL,
  GeminiClassifier,
  GeminiContentGenerator,
  OllamaClassifier,
  OllamaContentGenerator,
  getAiProvider,
  getOllamaModel,
} from "../src/ai/index.js";
import { ClassificationError } from "../src/ai/ClassificationError.js";
import { ContentGenerationError } from "../src/ai/ContentGenerationError.js";
import { CONTENT_GENERATION_PROMPT } from "../src/ai/contentPrompt.js";
import type { ClassifyOptions } from "../src/ai/AIClassifier.js";
import type { ClassifyProductInput } from "../src/ai/schemas.js";
import type { GenerateContentInput } from "../src/ai/contentSchema.js";
import { DEFAULT_CATEGORIES } from "../src/settings/index.js";

const enabledCategories = DEFAULT_CATEGORIES.filter((c) => c.enabled);
const classifyOptions: ClassifyOptions = { enabledCategories };

const originalProvider = process.env.AI_PROVIDER;
const originalOllamaModel = process.env.OLLAMA_MODEL;

afterEach(() => {
  if (originalProvider === undefined) {
    delete process.env.AI_PROVIDER;
  } else {
    process.env.AI_PROVIDER = originalProvider;
  }
  if (originalOllamaModel === undefined) {
    delete process.env.OLLAMA_MODEL;
  } else {
    process.env.OLLAMA_MODEL = originalOllamaModel;
  }
});

function sampleProduct(
  overrides: Partial<ClassifyProductInput> = {},
): ClassifyProductInput {
  return {
    id: "1",
    name: "Elegant Women's Dress",
    attributes: ["Blue", "S"],
    sizes: ["S", "M"],
    colors: ["Blue"],
    primaryImage: "https://example.com/dress.jpg",
    images: ["https://example.com/dress.jpg"],
    ...overrides,
  };
}

function sampleContentInput(
  overrides: Partial<GenerateContentInput> = {},
): GenerateContentInput {
  return {
    id: "1",
    name: "Elegant Women's Dress",
    category: "Dress",
    attributes: ["Blue", "S"],
    sizes: ["S", "M"],
    colors: ["Blue"],
    primaryImage: "https://example.com/dress.jpg",
    images: ["https://example.com/dress.jpg"],
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function isChatRequest(url: string | URL | Request, init?: RequestInit): boolean {
  const href =
    typeof url === "string"
      ? url
      : url instanceof URL
        ? url.toString()
        : url.url;
  return href.includes("/api/chat") || init?.method === "POST";
}

describe("AI provider selection", () => {
  it("defaults to gemini when AI_PROVIDER is unset", () => {
    delete process.env.AI_PROVIDER;
    assert.equal(getAiProvider(), "gemini");
    assert.ok(createClassifier() instanceof GeminiClassifier);
    assert.ok(createContentGenerator() instanceof GeminiContentGenerator);
  });

  it("selects Ollama when AI_PROVIDER=ollama", () => {
    process.env.AI_PROVIDER = "ollama";
    assert.equal(getAiProvider(), "ollama");
    assert.ok(createClassifier() instanceof OllamaClassifier);
    assert.ok(createContentGenerator() instanceof OllamaContentGenerator);
  });

  it("selects Gemini when AI_PROVIDER=gemini", () => {
    process.env.AI_PROVIDER = "gemini";
    assert.equal(getAiProvider(), "gemini");
    assert.ok(createClassifier() instanceof GeminiClassifier);
    assert.ok(createContentGenerator() instanceof GeminiContentGenerator);
  });

  it("defaults OLLAMA_MODEL to gemma3:4b", () => {
    delete process.env.OLLAMA_MODEL;
    assert.equal(DEFAULT_OLLAMA_MODEL, "gemma3:4b");
    assert.equal(getOllamaModel(), "gemma3:4b");
  });

  it("reads OLLAMA_MODEL override", () => {
    process.env.OLLAMA_MODEL = "gemma3:4b";
    assert.equal(getOllamaModel(), "gemma3:4b");
  });
});

describe("OllamaClassifier (mocked HTTP)", () => {
  it("classifies successfully with structured JSON using gemma3:4b", async () => {
    let seenBody: unknown;
    const classifier = new OllamaClassifier({
      baseUrl: "http://ollama.test",
      model: "gemma3:4b",
      fetchImpl: async (url, init) => {
        if (!isChatRequest(url, init)) {
          return new Response("not-an-image-json", {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        seenBody = JSON.parse(String(init?.body));
        return jsonResponse({
          message: {
            role: "assistant",
            content: JSON.stringify({
              category: "Dress",
              confidence: 0.93,
              reason: "One-piece silhouette.",
            }),
          },
        });
      },
    });

    const result = await classifier.classifyProduct(
      sampleProduct(),
      classifyOptions,
    );
    assert.equal(result.category, "dress");
    assert.equal(result.confidence, 0.93);

    const body = seenBody as {
      model: string;
      messages: Array<{ content: string; images?: string[] }>;
      format: { properties: { category: { enum: string[] } } };
      options: { temperature: number };
    };
    assert.equal(body.model, "gemma3:4b");
    assert.equal(body.options.temperature, 0);
    assert.ok(
      body.messages.some((m) => m.content.includes("Elegant Women's Dress")),
    );
    assert.ok(body.format.properties.category.enum.includes("Dress"));
    assert.ok(body.format.properties.category.enum.includes("Crop"));
  });

  it("attaches base64 image when primaryImage is fetchable", async () => {
    let seenBody: unknown;
    const classifier = new OllamaClassifier({
      model: "gemma3:4b",
      fetchImpl: async (url, init) => {
        if (!isChatRequest(url, init)) {
          return new Response(Buffer.from("fake-jpeg-bytes"), {
            status: 200,
            headers: { "Content-Type": "image/jpeg" },
          });
        }
        seenBody = JSON.parse(String(init?.body));
        return jsonResponse({
          message: {
            content: JSON.stringify({
              category: "Dress",
              confidence: 0.91,
              reason: "Dress from image + name.",
            }),
          },
        });
      },
    });

    await classifier.classifyProduct(sampleProduct(), classifyOptions);
    const body = seenBody as {
      messages: Array<{ role: string; images?: string[] }>;
    };
    const user = body.messages.find((m) => m.role === "user");
    assert.ok(user?.images && user.images.length === 1);
    assert.equal(user.images[0], Buffer.from("fake-jpeg-bytes").toString("base64"));
  });

  it("falls back to text-only when image fetch fails", async () => {
    let seenBody: unknown;
    const classifier = new OllamaClassifier({
      model: "gemma3:4b",
      fetchImpl: async (url, init) => {
        if (!isChatRequest(url, init)) {
          return new Response("missing", { status: 404 });
        }
        seenBody = JSON.parse(String(init?.body));
        return jsonResponse({
          message: {
            content: JSON.stringify({
              category: "Dress",
              confidence: 0.88,
              reason: "Name-based classification.",
            }),
          },
        });
      },
    });

    const result = await classifier.classifyProduct(
      sampleProduct(),
      classifyOptions,
    );
    assert.equal(result.category, "dress");
    const body = seenBody as {
      messages: Array<{ role: string; images?: string[] }>;
    };
    const user = body.messages.find((m) => m.role === "user");
    assert.equal(user?.images, undefined);
  });

  it("passes dynamic enabled categories into the prompt/schema", async () => {
    let seenBody: unknown;
    const subset = enabledCategories.filter((c) =>
      ["dress", "crop"].includes(c.id),
    );
    const classifier = new OllamaClassifier({
      fetchImpl: async (url, init) => {
        if (!isChatRequest(url, init)) {
          return new Response("x", {
            status: 200,
            headers: { "Content-Type": "text/plain" },
          });
        }
        seenBody = JSON.parse(String(init?.body));
        return jsonResponse({
          message: {
            content: JSON.stringify({
              category: "Crop",
              confidence: 0.8,
              reason: "Crop top.",
            }),
          },
        });
      },
    });

    await classifier.classifyProduct(sampleProduct(), {
      enabledCategories: subset,
    });

    const body = seenBody as {
      messages: Array<{ content: string }>;
      format: { properties: { category: { enum: string[] } } };
    };
    const userText = body.messages.map((m) => m.content).join("\n");
    assert.match(userText, /Crop/);
    assert.match(userText, /Dress/);
    assert.equal(body.format.properties.category.enum.length, 2);
    assert.ok(!body.format.properties.category.enum.includes("Bag"));
  });

  it("rejects invalid JSON", async () => {
    const classifier = new OllamaClassifier({
      fetchImpl: async (url, init) => {
        if (!isChatRequest(url, init)) {
          return new Response("x", {
            status: 200,
            headers: { "Content-Type": "text/plain" },
          });
        }
        return jsonResponse({
          message: { content: "not-json" },
        });
      },
    });
    await assert.rejects(
      () => classifier.classifyProduct(sampleProduct(), classifyOptions),
      (error: unknown) =>
        error instanceof ClassificationError && error.code === "invalid_json",
    );
  });

  it("rejects invalid category", async () => {
    const classifier = new OllamaClassifier({
      fetchImpl: async (url, init) => {
        if (!isChatRequest(url, init)) {
          return new Response("x", {
            status: 200,
            headers: { "Content-Type": "text/plain" },
          });
        }
        return jsonResponse({
          message: {
            content: JSON.stringify({
              category: "Spaceship",
              confidence: 0.9,
              reason: "nope",
            }),
          },
        });
      },
    });
    await assert.rejects(
      () => classifier.classifyProduct(sampleProduct(), classifyOptions),
      (error: unknown) =>
        error instanceof ClassificationError && error.code === "invalid_schema",
    );
  });

  it("maps connection refused to provider_unavailable", async () => {
    const classifier = new OllamaClassifier({
      fetchImpl: async (url, init) => {
        if (!isChatRequest(url, init)) {
          return new Response("x", {
            status: 200,
            headers: { "Content-Type": "text/plain" },
          });
        }
        throw new Error("fetch failed: ECONNREFUSED");
      },
    });
    await assert.rejects(
      () => classifier.classifyProduct(sampleProduct(), classifyOptions),
      (error: unknown) =>
        error instanceof ClassificationError &&
        error.code === "provider_unavailable",
    );
  });
});

describe("OllamaContentGenerator (mocked HTTP)", () => {
  it("generates content successfully", async () => {
    let seenBody: unknown;
    const generator = new OllamaContentGenerator({
      model: "gemma3:4b",
      fetchImpl: async (_url, init) => {
        seenBody = JSON.parse(String(init?.body));
        return jsonResponse({
          message: {
            content: JSON.stringify({
              description:
                "Elegant and effortlessly stylish for a chic everyday look ✨",
            }),
          },
        });
      },
    });

    const result = await generator.generateContent(sampleContentInput());
    assert.equal(result.title, "Elegant Women's Dress");
    assert.match(result.caption, /Type: 👗/);
    assert.match(result.caption, /@jeremyorder/);
    assert.match(result.caption, /0912106382 or 14188966/);
    assert.match(result.caption, /Sizes: S, M/);
    assert.equal(result.caption.includes("4150"), false);
    assert.equal(result.caption.includes("ETB"), false);

    const body = seenBody as {
      model: string;
      messages: Array<{ content: string }>;
    };
    assert.equal(body.model, "gemma3:4b");
    const joined = body.messages.map((m) => m.content).join("\n");
    assert.ok(joined.includes(CONTENT_GENERATION_PROMPT.slice(0, 40)));
    const factsMatch = joined.match(
      /Product facts \(do not invent beyond these\):\n(\{[\s\S]*\})/,
    );
    assert.ok(factsMatch?.[1]);
    const facts = JSON.parse(factsMatch[1]) as Record<string, unknown>;
    assert.equal("salePrice" in facts, false);
    assert.equal("landedCost" in facts, false);
    assert.equal("sellingPrice" in facts, false);
    assert.equal("calculatedPrice" in facts, false);
    assert.equal("currency" in facts, false);
  });

  it("rejects malformed content JSON", async () => {
    const generator = new OllamaContentGenerator({
      fetchImpl: async () =>
        jsonResponse({
          message: { content: "{bad" },
        }),
    });
    await assert.rejects(
      () => generator.generateContent(sampleContentInput()),
      (error: unknown) =>
        error instanceof ContentGenerationError &&
        error.code === "invalid_json",
    );
  });

  it("rejects schema-invalid content", async () => {
    const generator = new OllamaContentGenerator({
      fetchImpl: async () =>
        jsonResponse({
          message: {
            content: JSON.stringify({ title: "Only title" }),
          },
        }),
    });
    await assert.rejects(
      () => generator.generateContent(sampleContentInput()),
      (error: unknown) =>
        error instanceof ContentGenerationError &&
        error.code === "invalid_schema",
    );
  });
});
