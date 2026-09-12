import type { SupabaseAdminClient } from "../db/supabaseClient.js";
import type { SheinProduct, SheinVariant } from "../types/Product.js";
import {
  applyProductPatch,
  mergeImportOntoExisting,
  resolveDisplayContent,
  sheinToPersisted,
} from "./productMerge.js";
import type {
  PersistedProduct,
  ProductPatch,
  ProductRepository,
  ProductUpsertInput,
  SocialContentFields,
} from "./types.js";

type ProductRow = {
  id: string;
  source: string;
  source_product_id: string;
  sku: string | null;
  name: string;
  original_price: number | null;
  sale_price: number | null;
  currency: string | null;
  ai_category: string | null;
  ai_confidence: number | null;
  ai_reason: string | null;
  final_category: string | null;
  sizes: string[] | null;
  colors: string[] | null;
  attributes: string[] | null;
  stock: boolean | null;
  primary_image: string | null;
  landed_cost: number | null;
  selling_price: number | null;
  approval_status: PersistedProduct["approvalStatus"];
  published: boolean;
  posting_status: PersistedProduct["postingStatus"];
  generated_title: string | null;
  generated_body: string | null;
  generated_caption: string | null;
  edited_title: string | null;
  edited_body: string | null;
  edited_caption: string | null;
  telegram_message_id: number | null;
  telegram_message_ids: number[] | null;
  telegram_media_group_id: string | null;
  telegram_chat_id: string | null;
  instagram_published?: boolean | null;
  instagram_posting_status?: PersistedProduct["instagramPostingStatus"] | null;
  instagram_media_id?: string | null;
  instagram_published_at?: string | null;
  instagram_error?: string | null;
  source_url: string | null;
  extracted_at: string | null;
  created_at: string;
  updated_at: string;
};

type VariantRow = {
  product_id: string;
  sku: string | null;
  attributes: string[] | null;
  original_price: number | null;
  sale_price: number | null;
  currency: string | null;
  stock: boolean | null;
  position: number;
};

type ImageRow = {
  product_id: string;
  url: string;
  position: number;
};

function contentFromParts(
  title: string | null,
  body: string | null,
  caption: string | null,
): SocialContentFields | null {
  if (
    (title == null || title === "") &&
    (body == null || body === "") &&
    (caption == null || caption === "")
  ) {
    return null;
  }
  return {
    title: title ?? "",
    body: body ?? "",
    caption: caption ?? "",
  };
}

function rowToProduct(
  row: ProductRow,
  variants: SheinVariant[],
  images: string[],
): PersistedProduct {
  const generated = contentFromParts(
    row.generated_title,
    row.generated_body,
    row.generated_caption,
  );
  const edited = contentFromParts(
    row.edited_title,
    row.edited_body,
    row.edited_caption,
  );
  const socialContent = resolveDisplayContent(generated, edited);
  const telegramPost =
    row.posting_status === "posted" && row.telegram_message_id != null
      ? {
          status: "posted" as const,
          messageId: row.telegram_message_id,
          messageIds: row.telegram_message_ids ?? undefined,
          mediaGroupId: row.telegram_media_group_id,
          chatId: row.telegram_chat_id ?? undefined,
        }
      : null;

  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    originalPrice: row.original_price,
    salePrice: row.sale_price,
    currency: row.currency,
    attributes: row.attributes ?? [],
    primaryImage: row.primary_image ?? images[0] ?? null,
    images: images.length > 0 ? images : row.primary_image ? [row.primary_image] : [],
    stock: row.stock,
    category: row.final_category,
    aiCategory: row.ai_category,
    aiConfidence: row.ai_confidence,
    aiReason: row.ai_reason,
    finalCategory: row.final_category,
    landedCost: row.landed_cost,
    calculatedPrice: row.landed_cost,
    sellingPrice: row.selling_price,
    source: "shein",
    variants,
    sizes: row.sizes ?? [],
    colors: row.colors ?? [],
    approvalStatus: row.approval_status,
    reviewStatus: row.approval_status,
    published: row.published,
    postingStatus: row.posting_status,
    socialContent,
    generatedContent: generated,
    telegramPost,
    instagramPublished: Boolean(row.instagram_published),
    instagramPostingStatus: row.instagram_posting_status ?? "idle",
    instagramMediaId: row.instagram_media_id ?? null,
    instagramPublishedAt: row.instagram_published_at ?? null,
    instagramError: row.instagram_error ?? null,
    sourceUrl: row.source_url,
    extractedAt: row.extracted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function contentEquals(
  a: SocialContentFields | null,
  b: SocialContentFields | null,
): boolean {
  if (!a && !b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  return a.title === b.title && a.body === b.body && a.caption === b.caption;
}

function productToRow(product: PersistedProduct): Record<string, unknown> {
  const generated = product.generatedContent;
  const display = product.socialContent;

  let generatedTitle: string | null = generated?.title ?? null;
  let generatedBody: string | null = generated?.body ?? null;
  let generatedCaption: string | null = generated?.caption ?? null;
  let editedTitle: string | null = null;
  let editedBody: string | null = null;
  let editedCaption: string | null = null;

  if (display) {
    if (!generated) {
      generatedTitle = display.title;
      generatedBody = display.body;
      generatedCaption = display.caption;
    } else if (!contentEquals(display, generated)) {
      editedTitle = display.title;
      editedBody = display.body;
      editedCaption = display.caption;
    }
  }

  return {
    id: product.id,
    source: "shein",
    source_product_id: product.id,
    sku: product.sku,
    name: product.name,
    original_price: product.originalPrice,
    sale_price: product.salePrice,
    currency: product.currency,
    ai_category: product.aiCategory,
    ai_confidence: product.aiConfidence,
    ai_reason: product.aiReason,
    final_category: product.finalCategory,
    sizes: product.sizes,
    colors: product.colors,
    attributes: product.attributes,
    stock: product.stock,
    primary_image: product.primaryImage,
    landed_cost: product.landedCost,
    selling_price: product.sellingPrice,
    approval_status: product.approvalStatus,
    published: product.published,
    posting_status: product.postingStatus,
    generated_title: generatedTitle,
    generated_body: generatedBody,
    generated_caption: generatedCaption,
    edited_title: editedTitle,
    edited_body: editedBody,
    edited_caption: editedCaption,
    telegram_message_id: product.telegramPost?.messageId ?? null,
    telegram_message_ids: product.telegramPost?.messageIds ?? null,
    telegram_media_group_id: product.telegramPost?.mediaGroupId ?? null,
    telegram_chat_id:
      product.telegramPost?.chatId != null
        ? String(product.telegramPost.chatId)
        : null,
    instagram_published: product.instagramPublished,
    instagram_posting_status: product.instagramPostingStatus,
    instagram_media_id: product.instagramMediaId,
    instagram_published_at: product.instagramPublishedAt,
    instagram_error: product.instagramError,
    source_url: product.sourceUrl ?? null,
    extracted_at: product.extractedAt ?? null,
    updated_at: new Date().toISOString(),
  };
}

function dbUnavailable(cause: unknown): Error {
  const detail = cause instanceof Error ? cause.message : String(cause);
  return new Error(`Database unavailable. Product was not saved. ${detail}`);
}

export class SupabaseProductRepository implements ProductRepository {
  constructor(private readonly client: SupabaseAdminClient) {}

  async list(): Promise<PersistedProduct[]> {
    const { data, error } = await this.client
      .from("products")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) {
      throw dbUnavailable(error);
    }
    const rows = (data ?? []) as ProductRow[];
    return this.hydrateMany(rows);
  }

  async getById(id: string): Promise<PersistedProduct | null> {
    const { data, error } = await this.client
      .from("products")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      throw dbUnavailable(error);
    }
    if (!data) {
      return null;
    }
    const [product] = await this.hydrateMany([data as ProductRow]);
    return product ?? null;
  }

  async upsertFromImport(
    inputs: ProductUpsertInput[],
  ): Promise<PersistedProduct[]> {
    if (inputs.length === 0) {
      return [];
    }

    const ids = inputs.map((i) => i.product.id);
    const existingById = new Map<string, PersistedProduct>();
    const { data: existingRows, error: existingError } = await this.client
      .from("products")
      .select("*")
      .in("id", ids);
    if (existingError) {
      throw dbUnavailable(existingError);
    }
    if (existingRows && existingRows.length > 0) {
      const hydrated = await this.hydrateMany(existingRows as ProductRow[]);
      for (const product of hydrated) {
        existingById.set(product.id, product);
      }
    }

    const merged: PersistedProduct[] = inputs.map((input) => {
      const existing = existingById.get(input.product.id);
      if (existing) {
        const next = mergeImportOntoExisting(existing, input.product);
        if (input.sourceUrl !== undefined) {
          next.sourceUrl = input.sourceUrl;
        }
        if (input.extractedAt !== undefined) {
          next.extractedAt = input.extractedAt;
        }
        return next;
      }
      return sheinToPersisted(input.product, {
        sourceUrl: input.sourceUrl ?? null,
        extractedAt: input.extractedAt ?? null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    });

    const rows = merged.map(productToRow);
    const { error: upsertError } = await this.client
      .from("products")
      .upsert(rows, { onConflict: "id" });
    if (upsertError) {
      throw dbUnavailable(upsertError);
    }

    await this.replaceChildren(merged);

    return merged;
  }

  async update(id: string, patch: ProductPatch): Promise<PersistedProduct> {
    const current = await this.getById(id);
    if (!current) {
      throw new Error(`Product "${id}" not found.`);
    }
    const next = applyProductPatch(current, patch);
    const row = productToRow(next);
    const { error } = await this.client.from("products").update(row).eq("id", id);
    if (error) {
      throw dbUnavailable(error);
    }
    return next;
  }

  async delete(id: string): Promise<void> {
    const { error } = await this.client.from("products").delete().eq("id", id);
    if (error) {
      throw dbUnavailable(error);
    }
  }

  private async replaceChildren(products: PersistedProduct[]): Promise<void> {
    const ids = products.map((p) => p.id);
    const { error: delVarErr } = await this.client
      .from("product_variants")
      .delete()
      .in("product_id", ids);
    if (delVarErr) {
      throw dbUnavailable(delVarErr);
    }
    const { error: delImgErr } = await this.client
      .from("product_images")
      .delete()
      .in("product_id", ids);
    if (delImgErr) {
      throw dbUnavailable(delImgErr);
    }

    const variantRows: Record<string, unknown>[] = [];
    const imageRows: Record<string, unknown>[] = [];
    for (const product of products) {
      product.variants.forEach((variant, position) => {
        variantRows.push({
          product_id: product.id,
          sku: variant.sku,
          attributes: variant.attributes,
          original_price: variant.originalPrice,
          sale_price: variant.salePrice,
          currency: variant.currency,
          stock: variant.stock,
          position,
        });
      });
      product.images.forEach((url, position) => {
        imageRows.push({
          product_id: product.id,
          url,
          position,
        });
      });
    }

    if (variantRows.length > 0) {
      const { error } = await this.client
        .from("product_variants")
        .insert(variantRows);
      if (error) {
        throw dbUnavailable(error);
      }
    }
    if (imageRows.length > 0) {
      const { error } = await this.client
        .from("product_images")
        .insert(imageRows);
      if (error) {
        throw dbUnavailable(error);
      }
    }
  }

  private async hydrateMany(rows: ProductRow[]): Promise<PersistedProduct[]> {
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map((r) => r.id);
    const [{ data: variants, error: vErr }, { data: images, error: iErr }] =
      await Promise.all([
        this.client
          .from("product_variants")
          .select("*")
          .in("product_id", ids)
          .order("position", { ascending: true }),
        this.client
          .from("product_images")
          .select("*")
          .in("product_id", ids)
          .order("position", { ascending: true }),
      ]);
    if (vErr) {
      throw dbUnavailable(vErr);
    }
    if (iErr) {
      throw dbUnavailable(iErr);
    }

    const variantsByProduct = new Map<string, SheinVariant[]>();
    for (const row of (variants ?? []) as VariantRow[]) {
      const list = variantsByProduct.get(row.product_id) ?? [];
      list.push({
        sku: row.sku,
        attributes: row.attributes ?? [],
        originalPrice: row.original_price,
        salePrice: row.sale_price,
        currency: row.currency,
        stock: row.stock,
      });
      variantsByProduct.set(row.product_id, list);
    }

    const imagesByProduct = new Map<string, string[]>();
    for (const row of (images ?? []) as ImageRow[]) {
      const list = imagesByProduct.get(row.product_id) ?? [];
      list.push(row.url);
      imagesByProduct.set(row.product_id, list);
    }

    return rows.map((row) =>
      rowToProduct(
        row,
        variantsByProduct.get(row.id) ?? [],
        imagesByProduct.get(row.id) ?? [],
      ),
    );
  }
}

/** Exported for unit tests of row mapping helpers if needed. */
export function mapSheinForTest(product: SheinProduct): PersistedProduct {
  return sheinToPersisted(product);
}
