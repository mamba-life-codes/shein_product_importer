export interface AITikTokPlanGenerator {
  generatePlan(
    input: import("./tiktokPlanSchema.js").TikTokPlanGenerateInput,
  ): Promise<import("./tiktokPlanSchema.js").TikTokPlanResult>;
}
