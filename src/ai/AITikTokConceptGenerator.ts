import type {
  TikTokConceptGenerateInput,
  TikTokCreativeConceptResult,
} from "./tiktokConceptSchema.js";

export interface AITikTokConceptGenerator {
  generateConcept(
    input: TikTokConceptGenerateInput,
  ): Promise<TikTokCreativeConceptResult>;
}
