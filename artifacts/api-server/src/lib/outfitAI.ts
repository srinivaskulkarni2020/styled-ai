import { anthropic } from "@workspace/integrations-anthropic-ai";
import { generateImageBuffer } from "@workspace/integrations-openai-ai-server/image";

const PORTAL_URL_FORMATS: Record<string, { color: string; urlTemplate: string }> = {
  "Myntra":         { color: "#FF3F6C", urlTemplate: "https://www.myntra.com/search?rawQuery={query}" },
  "Amazon Fashion": { color: "#FF9900", urlTemplate: "https://www.amazon.in/s?k={query}&i=fashion" },
  "Ajio":           { color: "#C00D0D", urlTemplate: "https://www.ajio.com/search/?text={query}" },
  "Flipkart":       { color: "#2874F0", urlTemplate: "https://www.flipkart.com/search?q={query}&sid=clo" },
  "Nykaa Fashion":  { color: "#FC2779", urlTemplate: "https://www.nykaafashion.com/search?searchValue={query}" },
  "Meesho":         { color: "#9747FF", urlTemplate: "https://www.meesho.com/search?q={query}" },
  "H&M":            { color: "#E50010", urlTemplate: "https://www2.hm.com/en_in/search-results.html?q={query}" },
  "Zara":           { color: "#1D1D1B", urlTemplate: "https://www.zara.com/in/en/search?searchTerm={query}" },
};

export interface OutfitOptions {
  portals: string[];
  minRating: number;
  budgetMin: number;
  budgetMax: number;
  outfitCount: number;
}

function parseJSON(text: string): unknown {
  let t = text.trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```[a-z]*\n?/, "").replace(/\n?```$/, "");
  }
  try {
    return JSON.parse(t);
  } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error("No valid JSON in AI response");
  }
}

// ─── Phase 1: Outfit structure (fast ~4-6s) ───────────────────────────────────
// Small output (≤800 tokens), runs in PARALLEL with Phase 2.

export async function generateOutfitStructures(
  prompt: string,
  options: OutfitOptions
): Promise<Record<string, unknown>[]> {
  const { outfitCount, budgetMin, budgetMax } = options;
  const isMulti = outfitCount > 1;

  const singleSchema = `{"outfitTitle":"string","styleDescription":"1-2 sentences","occasion":"string","targetProfile":"string","totalBudgetMin":${budgetMin || 2000},"totalBudgetMax":${budgetMax || 8000},"items":[{"id":"top","category":"string","description":"specific item","color":"color","whyRecommended":"why","portalProducts":[]}]}`;
  const schema = isMulti ? `{"outfits":[${singleSchema}]}` : singleSchema;

  const t0 = Date.now();
  const msg = await anthropic.messages.create({
    model: "claude-haiku-4-5",
    max_tokens: isMulti ? 1600 : 800,
    system: `You are an Indian fashion stylist AI. Generate ${isMulti ? `exactly ${outfitCount} distinct` : "one"} outfit${isMulti ? "s" : ""}.
RULES: Return ONLY raw JSON. Exactly 3 items per outfit with ids: "top", "bottom", "footwear". Leave portalProducts as []. Keep descriptions under 10 words each.
OUTPUT SCHEMA: ${schema}`,
    messages: [{ role: "user", content: `${isMulti ? `Exactly ${outfitCount} outfits` : "One outfit"} for: ${prompt}` }],
  });
  console.log(`[AI] Structure done in ${Date.now() - t0}ms`);

  const block = msg.content[0];
  if (block.type !== "text") throw new Error("Unexpected response type");

  const data = parseJSON(block.text) as Record<string, unknown>;
  if (isMulti && "outfits" in data && Array.isArray(data.outfits)) {
    return data.outfits as Record<string, unknown>[];
  }
  return [data];
}

// ─── Phase 2: Portal products (runs in PARALLEL with Phase 1) ────────────────
// Uses the user's prompt directly — starts at t=0, doesn't need Phase 1 output.
// Returns itemProducts keyed by "top" | "bottom" | "footwear".

export async function generatePortalProducts(
  prompt: string,
  options: OutfitOptions
): Promise<Record<string, unknown[]>> {
  const { portals, minRating, budgetMin, budgetMax } = options;
  const validPortals = portals.filter((p) => PORTAL_URL_FORMATS[p]);

  const portalLines = validPortals
    .map((p) => {
      const info = PORTAL_URL_FORMATS[p];
      return `- "${p}" color:"${info.color}" url:${info.urlTemplate.replace("{query}", "TERMS")}`;
    })
    .join("\n");

  // Compact product schema — lean fields to minimise token count
  const pSchema = `{"portal":"NAME","portalColor":"HEX","productName":"Brand Item Name","brand":"Brand","price":999,"originalPrice":1299,"discountPercent":23,"rating":4.3,"reviewCount":180,"productUrl":"URL","isBestBuy":false,"bestBuyReason":""}`;

  // Token budget: ~100 tokens per product, plus 300 overhead
  const maxTok = Math.min(validPortals.length * 3 * 100 + 300, 4000);

  const t0 = Date.now();
  const msg = await anthropic.messages.create({
    model: "claude-haiku-4-5",
    max_tokens: maxTok,
    system: `You are an Indian fashion shopping assistant. For a style request, generate portal product links for top, bottom, and footwear.

PORTALS (replace TERMS with URL-encoded search terms):
${portalLines}

RULES:
- Return ONLY raw JSON, no markdown
- Each of top/bottom/footwear gets ${validPortals.length} product entries (one per portal)
- Prices in INR, rating ≥ ${minRating}, budget ₹${budgetMin || 500}–₹${budgetMax || 15000} per item
- Mark isBestBuy:true on the best-value option per category
- Use short, descriptive productName (under 8 words)

OUTPUT: {"itemProducts":{"top":[${pSchema}],"bottom":[...],"footwear":[...]}}`,
    messages: [{ role: "user", content: `Style request: "${prompt}"` }],
  });
  console.log(`[AI] Products done in ${Date.now() - t0}ms`);

  const block = msg.content[0];
  if (block.type !== "text") throw new Error("Products unexpected response");

  const data = parseJSON(block.text) as { itemProducts?: Record<string, unknown[]> };
  return data.itemProducts ?? {};
}

// ─── Image generation (on-demand only, NOT called in auto pipeline) ───────────

export async function generateOutfitImage(imagePrompt: string): Promise<string | null> {
  try {
    const fullPrompt = `Indian fashion editorial photo. ${imagePrompt}. Professional lighting, clean white background, magazine quality.`;
    const buffer = await generateImageBuffer(fullPrompt, "1024x1024");
    return `data:image/png;base64,${buffer.toString("base64")}`;
  } catch (err) {
    console.error("Image generation failed:", err);
    return null;
  }
}
