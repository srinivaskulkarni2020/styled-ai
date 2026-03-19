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
  // Strip markdown code fences
  if (t.startsWith("```")) {
    t = t.replace(/^```[a-z]*\n?/, "").replace(/\n?```$/, "").trim();
  }
  // Try direct parse
  try {
    return JSON.parse(t);
  } catch {
    // Try extracting the outermost {...} block
    const m = t.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        return JSON.parse(m[0]);
      } catch {
        // Try fixing common Claude JSON issues:
        // 1. Trailing commas before ] or }
        // 2. Single quotes instead of double quotes (unlikely but possible)
        let fixed = m[0]
          .replace(/,\s*([\]}])/g, "$1") // remove trailing commas
          .replace(/[\u0000-\u001F]/g, " "); // remove control chars
        try {
          return JSON.parse(fixed);
        } catch (e) {
          console.error("[parseJSON] Could not parse after fixes. Text snippet:", t.slice(0, 300));
          throw new Error(`JSON parse failed: ${e}`);
        }
      }
    }
    throw new Error("No valid JSON block found in AI response");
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

  // Token budget: ~160 tokens per product × 3 items × portals, plus 400 overhead
  const maxTok = Math.min(validPortals.length * 3 * 160 + 400, 5000);

  const t0 = Date.now();
  const msg = await anthropic.messages.create({
    model: "claude-haiku-4-5",
    max_tokens: maxTok,
    system: `You are an Indian fashion shopping assistant. For a style request, generate product links for top, bottom, and footwear.

PORTALS (replace TERMS with URL-encoded search terms, ASCII only, no spaces):
${portalLines}

CRITICAL JSON RULES — failure to follow will break the app:
- Return ONLY raw JSON, absolutely no markdown or code fences
- All string values must use double quotes, properly escaped
- productUrl must be a valid URL string with no unescaped quotes or special chars
- productName must be plain ASCII text only (no ₹ or special symbols)
- brand must be plain ASCII text only
- Each of top/bottom/footwear gets exactly ${validPortals.length} product objects (one per portal)
- Prices are plain numbers (no currency symbols): price and originalPrice as integers
- rating is a float (e.g. 4.3), reviewCount is an integer
- Mark isBestBuy:true on the single best-value option per category
- bestBuyReason: short plain text, max 8 words, empty string if not best buy

Budget per item: INR ${budgetMin || 500}–${budgetMax || 15000}, minimum rating ${minRating}

OUTPUT FORMAT (exact structure required):
{"itemProducts":{"top":[${pSchema}],"bottom":[${pSchema}],"footwear":[${pSchema}]}}`,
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
