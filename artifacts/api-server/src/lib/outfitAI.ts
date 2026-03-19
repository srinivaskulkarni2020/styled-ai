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
      return `  - "${p}" | portalColor: "${info.color}" | URL format: ${info.urlTemplate.replace("{query}", "SEARCH_TERMS_HERE")}`;
    })
    .join("\n");

  const singleStructure = `{
  "outfitTitle": "Catchy outfit name",
  "styleDescription": "2-3 sentence style description",
  "occasion": "Best occasion",
  "targetProfile": "Who this is for",
  "totalBudgetMin": ${budgetMin || 2000},
  "totalBudgetMax": ${budgetMax || 8000},
  "imagePrompt": "Detailed fashion photography prompt: garments, colors, styling, model, background",
  "items": [
    {
      "id": "top",
      "category": "Category name",
      "description": "Specific item description",
      "color": "Color/pattern",
      "whyRecommended": "Why it works",
      "portalProducts": [
        {
          "portal": "PORTAL_NAME",
          "portalColor": "PORTAL_COLOR",
          "productName": "Brand + product name with color and material",
          "brand": "Brand name",
          "price": 999,
          "originalPrice": 1699,
          "discountPercent": 41,
          "rating": 4.3,
          "reviewCount": 234,
          "productUrl": "CONSTRUCTED_URL",
          "isBestBuy": false,
          "bestBuyReason": ""
        }
      ]
    }
  ]
}`;

  const multiStructure = `{
  "outfits": [
    {
      "outfitTitle": "Catchy outfit name",
      "styleDescription": "2-3 sentence style description",
      "occasion": "Best occasion",
      "targetProfile": "Who this is for",
      "totalBudgetMin": ${budgetMin || 2000},
      "totalBudgetMax": ${budgetMax || 8000},
      "imagePrompt": "Detailed fashion photography prompt",
      "items": [
        {
          "id": "top",
          "category": "Category name",
          "description": "Specific item description",
          "color": "Color/pattern",
          "whyRecommended": "Why it works",
          "portalProducts": [
            {
              "portal": "PORTAL_NAME",
              "portalColor": "PORTAL_COLOR",
              "productName": "Brand + product with color and material",
              "brand": "Brand name",
              "price": 999,
              "originalPrice": 1699,
              "discountPercent": 41,
              "rating": 4.3,
              "reviewCount": 234,
              "productUrl": "CONSTRUCTED_URL",
              "isBestBuy": false,
              "bestBuyReason": ""
            }
          ]
        }
      ]
    }
  ]
}`;

  return `You are an expert Indian fashion stylist AI. Generate ${multi ? `exactly ${outfitCount} distinct` : "a"} personalized outfit recommendation${multi ? "s" : ""}.

CRITICAL: Return ONLY valid JSON. No markdown, no code blocks, no explanation. Just raw JSON.

${multi ? `Return this structure:\n${multiStructure}` : `Return this structure:\n${singleStructure}`}

PORTALS TO USE (generate one portalProduct entry per portal per item):
${portalLines}

CRITICAL URL RULES:
- Replace SEARCH_TERMS_HERE with URL-encoded natural search terms specific to the product (e.g. "women+floral+kurta+cotton")
- Use only the URL formats shown above — no extra query params
- Match the portalColor exactly as shown

FILTERS TO APPLY:
- Only recommend products with rating ≥ ${minRating} stars
- Total outfit budget: ₹${budgetMin || 1000} – ₹${budgetMax || 50000}
- Prices must reflect real Indian market prices in INR
- Each item must have exactly ${portals.length} portalProduct entr${portals.length === 1 ? "y" : "ies"} (one per portal above)

Include 3–5 outfit items (top, bottom, footwear, accessories as appropriate).`;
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

async function generateOutfitImage(imagePrompt: string): Promise<string | null> {
  try {
    const fullPrompt = `High-quality Indian fashion editorial photography. ${imagePrompt}. Professional lighting, clean background, style magazine aesthetic.`;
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
    ? `Generate exactly ${outfitCount} distinct complete outfits for: ${prompt}`
    : `Create a complete outfit for: ${prompt}`;

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 8192,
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

  const outfitsWithImages = await Promise.all(
    outfits.map(async (outfit) => {
      const imagePrompt = outfit.imagePrompt as string | undefined;
      if (imagePrompt) {
        const outfitImage = await generateOutfitImage(imagePrompt);
        return { ...outfit, outfitImage };
      }
      return outfit;
    })
  );

  return outfitsWithImages;
}
