import { describe, it, expect } from "vitest";
import { buildImagePrompt } from "../lib/outfitAI.js";

const SAMPLE_OUTFIT = {
  outfitTitle: "Mountain Adventure Look",
  styleDescription: "Comfortable and practical outfit for trekking.",
  occasion: "Hill station trip",
  targetProfile: "16-year-old Indian girl",
  totalBudgetMin: 2000,
  totalBudgetMax: 8000,
  items: [
    { id: "top", category: "Top", description: "Warm navy fleece jacket", color: "navy", whyRecommended: "Keeps warm", portalProducts: [] },
    { id: "bottom", category: "Bottom", description: "Grey trekking trousers", color: "grey", whyRecommended: "Durable", portalProducts: [] },
    { id: "footwear", category: "Footwear", description: "Brown leather hiking boots", color: "brown", whyRecommended: "Good grip", portalProducts: [] },
  ],
};

describe("buildImagePrompt — unit tests", () => {
  it("includes sanitized targetProfile (age/demographic) in prompt", () => {
    const prompt = buildImagePrompt(SAMPLE_OUTFIT, "Himachal Pradesh trip for young woman");
    // "16-year-old" → "young", "girl" → "woman" after sanitization
    expect(prompt.toLowerCase()).toContain("young indian woman");
    expect(prompt.toLowerCase()).not.toContain("16-year-old");
    expect(prompt.toLowerCase()).not.toContain("teenage");
  });

  it("includes the full user prompt context (location/occasion)", () => {
    const prompt = buildImagePrompt(SAMPLE_OUTFIT, "Himachal Pradesh trekking outfit for teenage girl");
    expect(prompt).toContain("Himachal Pradesh trekking outfit for teenage girl");
  });

  it("includes all three clothing item descriptions", () => {
    const prompt = buildImagePrompt(SAMPLE_OUTFIT, "any prompt");
    expect(prompt).toContain("Warm navy fleece jacket");
    expect(prompt).toContain("Grey trekking trousers");
    expect(prompt).toContain("Brown leather hiking boots");
  });

  it("includes the occasion", () => {
    const prompt = buildImagePrompt(SAMPLE_OUTFIT, "any prompt");
    expect(prompt).toContain("Hill station trip");
  });

  it("includes the styleDescription", () => {
    const prompt = buildImagePrompt(SAMPLE_OUTFIT, "any prompt");
    expect(prompt).toContain("Comfortable and practical outfit for trekking");
  });

  it("directs the AI to use context-appropriate setting (NOT hardcoded white background)", () => {
    const prompt = buildImagePrompt(SAMPLE_OUTFIT, "any prompt");
    expect(prompt.toLowerCase()).not.toContain("white background");
    expect(prompt.toLowerCase()).toContain("background");
  });

  it("different user prompts produce different prompts (location matters)", () => {
    const mountainPrompt = buildImagePrompt(SAMPLE_OUTFIT, "Himachal Pradesh mountain trip");
    const beachPrompt = buildImagePrompt(SAMPLE_OUTFIT, "Goa beach party outfit");
    expect(mountainPrompt).not.toBe(beachPrompt);
    expect(mountainPrompt).toContain("Himachal Pradesh mountain trip");
    expect(beachPrompt).toContain("Goa beach party outfit");
  });

  it("handles missing optional fields gracefully", () => {
    const minimalOutfit = {};
    expect(() => buildImagePrompt(minimalOutfit, "casual outfit for Delhi")).not.toThrow();
    const prompt = buildImagePrompt(minimalOutfit, "casual outfit for Delhi");
    expect(prompt).toContain("young Indian person");
    expect(prompt).toContain("casual outfit for Delhi");
  });

  it("handles outfit with no items — falls back to outfitTitle", () => {
    const outfitNoItems = { ...SAMPLE_OUTFIT, items: [] };
    const prompt = buildImagePrompt(outfitNoItems, "any");
    expect(prompt).toContain("Mountain Adventure Look");
  });

  it("handles outfit with partial items (only top)", () => {
    const outfitPartial = {
      ...SAMPLE_OUTFIT,
      items: [{ id: "top", description: "White kurta", color: "white" }],
    };
    const prompt = buildImagePrompt(outfitPartial, "any");
    expect(prompt).toContain("White kurta");
  });

  it("returns a non-empty string", () => {
    const prompt = buildImagePrompt(SAMPLE_OUTFIT, "any");
    expect(typeof prompt).toBe("string");
    expect(prompt.length).toBeGreaterThan(50);
  });

  it("includes editorial photography keywords for image quality", () => {
    const prompt = buildImagePrompt(SAMPLE_OUTFIT, "any");
    expect(prompt.toLowerCase()).toMatch(/fashion|editorial|photograph/);
  });
});
