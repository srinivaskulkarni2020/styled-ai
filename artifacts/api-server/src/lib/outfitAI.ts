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

// ─── Phase 1: Outfit structure only (fast ~4-6s) ────────────────────────────
// Generates title, description, items — no portal products yet.
// Small output (~400-600 tokens) so Haiku is very fast.

export async function generateOutfitStructures(
  prompt: string,
  options: OutfitOptions
): Promise<Record<string, unknown>[]> {
  const { outfitCount } = options;
  const isMulti = outfitCount > 1;

  const singleSchema = `{"outfitTitle":"string","styleDescription":"1-2 sentence style desc","occasion":"string","targetProfile":"string","totalBudgetMin":${options.budgetMin || 2000},"totalBudgetMax":${options.budgetMax || 8000},"imagePrompt":"1 sentence fashion editorial photo description","items":[{"id":"top","category":"string","description":"specific item description","color":"color/pattern","whyRecommended":"why it works","portalProducts":[]}]}`;

  const schema = isMulti
    ? `{"outfits":[${singleSchema}]}`
    : singleSchema;

  const system = `You are an Indian fashion stylist AI. Generate ${isMulti ? `exactly ${outfitCount} distinct` : "one"} outfit recommendation${isMulti ? "s" : ""}.

RULES:
- Return ONLY raw JSON, no markdown, no code blocks
- Include exactly 3 items per outfit: top, bottom, footwear
- Keep styleDescription to 1-2 sentences, descriptions concise
- Leave portalProducts as empty array [] — they will be added later
- Budget ₹${options.budgetMin || 1000}–₹${options.budgetMax || 50000}

OUTPUT SCHEMA:
${schema}`;

  const msg = await anthropic.messages.create({
    model: "claude-haiku-4-5",
    max_tokens: isMulti ? 2000 : 1000,
    system,
    messages: [{ role: "user", content: isMulti ? `Generate exactly ${outfitCount} outfits for: ${prompt}` : `Create an outfit for: ${prompt}` }],
  });

  const block = msg.content[0];
  if (block.type !== "text") throw new Error("Unexpected response type");

  const data = parseJSON(block.text) as Record<string, unknown>;

  if (isMulti && "outfits" in data && Array.isArray(data.outfits)) {
    return data.outfits as Record<string, unknown>[];
  }
  return [data];
}

// ─── Phase 2: Portal products for all items (background ~10-20s) ─────────────
// Runs after job is already "done" — client lazy-loads products.

export async function generatePortalProductsForOutfit(
  outfit: Record<string, unknown>,
  options: OutfitOptions
): Promise<Record<string, unknown>> {
  const { portals, minRating, budgetMin, budgetMax } = options;

  const validPortals = portals.filter((p) => PORTAL_URL_FORMATS[p]);
  const portalLines = validPortals
    .map((p) => {
      const info = PORTAL_URL_FORMATS[p];
      return `- "${p}" color:"${info.color}" url:${info.urlTemplate.replace("{query}", "TERMS")}`;
    })
    .join("\n");

  const items = (outfit.items as Record<string, unknown>[]) ?? [];
  const itemList = items
    .map((item) => `- ${item.id}: "${item.description}" (${item.color})`)
    .join("\n");

  const productSchema = `{"portal":"NAME","portalColor":"COLOR","productName":"Brand + item name","brand":"Brand","price":999,"originalPrice":1299,"discountPercent":23,"rating":4.3,"reviewCount":234,"productUrl":"URL","isBestBuy":false,"bestBuyReason":""}`;

  const system = `You are an Indian fashion product search assistant. Find shopping links for outfit items.

PORTALS (replace TERMS with URL-encoded search words):
${portalLines}

RULES:
- Return ONLY raw JSON, no markdown
- Each item gets exactly ${validPortals.length} portalProduct entries (one per portal)
- Rating ≥ ${minRating}, prices in INR ₹${budgetMin || 500}–₹${budgetMax || 15000} per item
- Mark isBestBuy:true for the single best value product per item
- Replace TERMS in URLs with relevant URL-encoded product search terms

OUTPUT SCHEMA:
{"itemProducts":{"ITEM_ID":[${productSchema}]}}`;

  const msg = await anthropic.messages.create({
    model: "claude-haiku-4-5",
    max_tokens: Math.min(400 * validPortals.length * items.length + 500, 8000),
    system,
    messages: [{
      role: "user",
      content: `Outfit: "${outfit.outfitTitle}"\nItems:\n${itemList}\n\nGenerate portal products for all ${items.length} items.`
    }],
  });

  const block = msg.content[0];
  if (block.type !== "text") throw new Error("Unexpected response type");

  const data = parseJSON(block.text) as { itemProducts?: Record<string, unknown[]> };
  const itemProducts = data.itemProducts ?? {};

  // Merge portal products back into outfit items
  const updatedItems = items.map((item) => ({
    ...item,
    portalProducts: itemProducts[item.id as string] ?? [],
  }));

  return { ...outfit, items: updatedItems };
}

// ─── Image generation ────────────────────────────────────────────────────────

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
