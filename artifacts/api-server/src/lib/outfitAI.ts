import { anthropic } from "@workspace/integrations-anthropic-ai";

const OUTFIT_SYSTEM_PROMPT = `You are an expert Indian fashion stylist AI. Given a user's request, generate a detailed, personalized outfit recommendation.

CRITICAL: You MUST return ONLY valid JSON. No markdown, no code blocks, no explanation. Just the raw JSON object.

Return exactly this structure:
{
  "outfitTitle": "Catchy outfit name",
  "styleDescription": "2-3 sentence style description",
  "occasion": "Best occasion for this outfit",
  "targetProfile": "Who this is for",
  "totalBudgetMin": 2500,
  "totalBudgetMax": 8000,
  "items": [
    {
      "id": "top",
      "category": "Category name",
      "description": "Specific item description",
      "color": "Color/pattern",
      "whyRecommended": "Why it works for this request",
      "portalProducts": [
        {
          "portal": "Myntra",
          "portalColor": "#FF3F6C",
          "productName": "Brand + specific product name with color and material",
          "brand": "Brand name",
          "price": 999,
          "originalPrice": 1699,
          "discountPercent": 41,
          "rating": 4.3,
          "reviewCount": 234,
          "productUrl": "https://www.myntra.com/shirts?rawQuery=BrandName+Color+Material+Type&sort=popularity&f=ratings:4TO5",
          "isBestBuy": false,
          "bestBuyReason": ""
        },
        {
          "portal": "Amazon Fashion",
          "portalColor": "#FF9900",
          "productName": "Brand + specific product name with color and material",
          "brand": "Brand name",
          "price": 899,
          "originalPrice": 1499,
          "discountPercent": 40,
          "rating": 4.4,
          "reviewCount": 445,
          "productUrl": "https://www.amazon.in/s?k=BrandName+Color+Material+Type&i=fashion&rh=p_72:1318476031",
          "isBestBuy": true,
          "bestBuyReason": "Best value: lowest price with 4.4-star rating from 445 buyers"
        }
      ]
    }
  ]
}

Include 3-5 outfit items (top, bottom, footwear, accessories, etc as appropriate). Each item must have exactly 2 portal products (Myntra and Amazon Fashion). Product URLs must be real search query URLs on Myntra/Amazon India. Only recommend products with 4+ star ratings. Budget should reflect Indian market prices in INR.`;

const MULTI_OUTFIT_SYSTEM_PROMPT = `You are an expert Indian fashion stylist AI. Generate MULTIPLE distinct outfit recommendations.

CRITICAL: You MUST return ONLY valid JSON. No markdown, no code blocks, no explanation. Just the raw JSON object.

Return exactly this structure:
{
  "outfits": [
    {
      "outfitTitle": "Catchy outfit name",
      "styleDescription": "2-3 sentence style description",
      "occasion": "Best occasion",
      "targetProfile": "Who this is for",
      "totalBudgetMin": 2500,
      "totalBudgetMax": 8000,
      "items": [...]
    }
  ]
}

Each outfit must follow the same item structure with portalProducts array containing Myntra and Amazon Fashion entries.`;

function detectOutfitCount(prompt: string): number {
  const p = prompt.toLowerCase();
  const patterns = [
    /(\d+)\s+outfits?/,
    /(\d+)\s+looks?/,
    /(\d+)\s+options?/,
    /(\d+)\s+combinations?/,
  ];
  for (const pattern of patterns) {
    const m = p.match(pattern);
    if (m) return Math.min(parseInt(m[1]), 3);
  }
  if (["two outfit", "two look", "2 outfit", "2 look", "both outfit", "couple of outfit",
       "two option", "2 option"].some(k => p.includes(k))) return 2;
  if (["three outfit", "3 outfit", "three look", "3 look"].some(k => p.includes(k))) return 3;
  return 1;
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

export async function generateOutfits(prompt: string): Promise<unknown[]> {
  const count = detectOutfitCount(prompt);
  const isMulti = count > 1;

  const systemMsg = isMulti ? MULTI_OUTFIT_SYSTEM_PROMPT : OUTFIT_SYSTEM_PROMPT;
  const userText = isMulti
    ? `Generate exactly ${count} different complete outfits for: ${prompt}`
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

  if (isMulti && "outfits" in data && Array.isArray(data.outfits)) {
    return data.outfits as unknown[];
  }
  return [data];
}
