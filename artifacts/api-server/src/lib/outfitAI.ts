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

function buildSystemPrompt(options: OutfitOptions, multi: boolean): string {
  const { portals, minRating, budgetMin, budgetMax, outfitCount } = options;

  const portalLines = portals
    .filter((p) => PORTAL_URL_FORMATS[p])
    .map((p) => {
      const info = PORTAL_URL_FORMATS[p];
      return `  - "${p}" color:"${info.color}" url:${info.urlTemplate.replace("{query}", "TERMS")}`;
    })
    .join("\n");

  const itemSchema = `{"id":"top","category":"string","description":"string","color":"string","whyRecommended":"string","portalProducts":[{"portal":"NAME","portalColor":"COLOR","productName":"string","brand":"string","price":999,"originalPrice":1299,"discountPercent":23,"rating":4.3,"reviewCount":200,"productUrl":"URL","isBestBuy":false,"bestBuyReason":""}]}`;

  const outfitSchema = `{"outfitTitle":"string","styleDescription":"2 sentences max","occasion":"string","targetProfile":"string","totalBudgetMin":${budgetMin || 2000},"totalBudgetMax":${budgetMax || 8000},"imagePrompt":"fashion photo description in 1 sentence","items":[${itemSchema}]}`;

  const schema = multi
    ? `{"outfits":[${outfitSchema}]}`
    : outfitSchema;

  return `You are an Indian fashion stylist AI. Generate ${multi ? `exactly ${outfitCount} distinct` : "one"} outfit recommendation${multi ? "s" : ""}.

RULES:
- Return ONLY raw JSON, no markdown or code blocks
- Each item needs exactly ${portals.length} portalProduct entries (one per portal)
- Ratings ≥ ${minRating}, budget ₹${budgetMin || 1000}–₹${budgetMax || 50000}, real INR prices
- 3–4 items per outfit (top, bottom, footwear, 1 accessory)
- Replace TERMS in URLs with URL-encoded product search keywords
- Keep descriptions concise

PORTALS:
${portalLines}

OUTPUT SCHEMA:
${schema}`;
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

export async function generateOutfits(
  prompt: string,
  options: OutfitOptions
): Promise<unknown[]> {
  const { outfitCount } = options;
  const isMulti = outfitCount > 1;

  const systemMsg = buildSystemPrompt(options, isMulti);
  const userText = isMulti
    ? `Generate exactly ${outfitCount} distinct outfits for: ${prompt}`
    : `Create an outfit for: ${prompt}`;

  const message = await anthropic.messages.create({
    model: "claude-haiku-4-5",
    max_tokens: isMulti ? 6000 : 3500,
    system: systemMsg,
    messages: [{ role: "user", content: userText }],
  });

  const block = message.content[0];
  if (block.type !== "text") throw new Error("Unexpected response type");

  const data = parseJSON(block.text) as Record<string, unknown>;

  let outfits: Record<string, unknown>[];
  if (isMulti && "outfits" in data && Array.isArray(data.outfits)) {
    outfits = data.outfits as Record<string, unknown>[];
  } else {
    outfits = [data];
  }

  return outfits;
}
