import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { outfitJobsTable } from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";
import {
  generateOutfitStructures,
  generatePortalProducts,
  generateOutfitImage,
  type OutfitOptions,
} from "../lib/outfitAI.js";

const router: IRouter = Router();

const DEFAULT_PORTALS = ["Myntra", "Amazon Fashion"];
const ALL_VALID_PORTALS = ["Myntra", "Amazon Fashion", "Ajio", "Flipkart", "Nykaa Fashion", "Meesho", "H&M", "Zara"];

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

function stripImages(outfits: unknown[]): unknown[] {
  return outfits.map((o) => {
    const outfit = o as Record<string, unknown>;
    const { outfitImage: _img, ...rest } = outfit;
    return rest;
  });
}

async function runJob(jobId: string, prompt: string, options: OutfitOptions): Promise<void> {
  const t0 = Date.now();
  try {
    console.log(`[Job ${jobId}] Starting Phase 1 (structure) + Phase 2 (products) in PARALLEL…`);

    // ── Launch BOTH calls simultaneously ─────────────────────────────────────
    // IMPORTANT: attach .catch() immediately so rejection is never "unhandled"
    // even if structure finishes first and we haven't awaited productsPromise yet.
    const structurePromise = generateOutfitStructures(prompt, options);
    const productsPromise = generatePortalProducts(prompt, options).catch((err) => {
      console.error(`[Job ${jobId}] Products error:`, err);
      return {} as Record<string, unknown[]>;
    });

    // ── Phase 1 completes first (~4-6s) — mark done so client can render ─────
    const outfits = await structurePromise;
    console.log(`[Job ${jobId}] Phase 1 done in ${Date.now() - t0}ms. Marking done…`);

    await db
      .update(outfitJobsTable)
      .set({ status: "done", outfits: outfits as unknown[] })
      .where(eq(outfitJobsTable.jobId, jobId));

    // ── Phase 2 products complete shortly after (~2-6s after Phase 1) ────────
    const itemProducts = await productsPromise; // .catch already attached above
    console.log(`[Job ${jobId}] Phase 2 done in ${Date.now() - t0}ms. Merging products…`);

    if (itemProducts && Object.keys(itemProducts).length > 0) {
      const withProducts = outfits.map((outfit) => {
        const items = (outfit.items as Record<string, unknown>[]) ?? [];
        return {
          ...outfit,
          items: items.map((item) => ({
            ...item,
            // Match by item.id ("top", "bottom", "footwear")
            portalProducts: itemProducts[item.id as string] ?? [],
          })),
        };
      });

      await db
        .update(outfitJobsTable)
        .set({ outfits: withProducts as unknown[] })
        .where(eq(outfitJobsTable.jobId, jobId));
      console.log(`[Job ${jobId}] Products saved. Total elapsed: ${Date.now() - t0}ms`);
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error(`[Job ${jobId}] Fatal error:`, errorMsg);
    await db
      .update(outfitJobsTable)
      .set({ status: "error", error: errorMsg })
      .where(eq(outfitJobsTable.jobId, jobId));
  }
}

// ── POST /api/outfit/start ────────────────────────────────────────────────────
router.post("/outfit/start", async (req, res) => {
  const { prompt, portals, minRating, budgetMin, budgetMax, outfitCount } = req.body as {
    prompt?: string;
    portals?: string[];
    minRating?: number;
    budgetMin?: number;
    budgetMax?: number;
    outfitCount?: number;
  };

  if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
    res.status(400).json({ error: "prompt is required" });
    return;
  }

  const validPortals = Array.isArray(portals)
    ? portals.filter((p) => ALL_VALID_PORTALS.includes(p))
    : DEFAULT_PORTALS;

  const options: OutfitOptions = {
    portals: validPortals.length > 0 ? validPortals : DEFAULT_PORTALS,
    minRating: typeof minRating === "number" ? Math.max(1, Math.min(5, minRating)) : 4,
    budgetMin: typeof budgetMin === "number" ? budgetMin : 1000,
    budgetMax: typeof budgetMax === "number" ? budgetMax : 10000,
    outfitCount: typeof outfitCount === "number" ? Math.max(1, Math.min(2, outfitCount)) : 1,
  };

  const jobId = generateId();
  await db.insert(outfitJobsTable).values({
    jobId,
    status: "analyzing",
    prompt: prompt.trim(),
    outfits: [],
    error: null,
  });

  runJob(jobId, prompt.trim(), options).catch(console.error);
  res.json({ jobId, status: "analyzing" });
});

// ── GET /api/outfit/poll/:jobId ───────────────────────────────────────────────
router.get("/outfit/poll/:jobId", async (req, res) => {
  const { jobId } = req.params;
  const jobs = await db
    .select()
    .from(outfitJobsTable)
    .where(eq(outfitJobsTable.jobId, jobId))
    .limit(1);

  if (jobs.length === 0) {
    res.status(404).json({ error: "Job not found" });
    return;
  }

  const job = jobs[0];
  const rawOutfits = (job.outfits ?? []) as unknown[];
  const stripped = stripImages(rawOutfits);

  // Tell the client whether products are loaded (any item has portalProducts > 0)
  const productsReady =
    stripped.length > 0 &&
    (stripped as Record<string, unknown>[]).every((o) => {
      const items = (o.items as Record<string, unknown>[]) ?? [];
      return items.every((it) => {
        const pp = (it.portalProducts as unknown[]) ?? [];
        return pp.length > 0;
      });
    });

  res.json({
    jobId: job.jobId,
    status: job.status,
    prompt: job.prompt,
    outfits: stripped,
    productsReady,
    error: job.error ?? null,
    createdAt: job.createdAt?.toISOString() ?? new Date().toISOString(),
  });
});

// ── GET /api/outfit/:jobId/image/:idx  (on-demand) ───────────────────────────
router.get("/outfit/:jobId/image/:idx", async (req, res) => {
  const { jobId, idx } = req.params;
  const outfitIndex = parseInt(idx, 10);

  if (isNaN(outfitIndex) || outfitIndex < 0) {
    res.status(400).json({ error: "Invalid outfit index" });
    return;
  }

  const jobs = await db
    .select()
    .from(outfitJobsTable)
    .where(eq(outfitJobsTable.jobId, jobId))
    .limit(1);

  if (jobs.length === 0) {
    res.status(404).json({ error: "Job not found" });
    return;
  }

  const outfits = (jobs[0].outfits ?? []) as Record<string, unknown>[];
  const outfit = outfits[outfitIndex];

  // Already generated — serve from DB
  if (outfit?.outfitImage) {
    res.json({ outfitImage: outfit.outfitImage, cached: true });
    return;
  }

  // Generate on demand
  if (!outfit) {
    res.status(404).json({ error: "Outfit not found" });
    return;
  }

  const imagePrompt = outfit.imagePrompt as string | undefined;
  const styleDescription = outfit.styleDescription as string | undefined;
  const title = outfit.outfitTitle as string | undefined;
  const prompt = imagePrompt || [title, styleDescription].filter(Boolean).join(". ");

  if (!prompt) {
    res.status(400).json({ error: "No image prompt available" });
    return;
  }

  try {
    const imgData = await generateOutfitImage(prompt);
    if (!imgData) {
      res.status(503).json({ error: "Image generation failed" });
      return;
    }

    // Save to DB
    outfits[outfitIndex] = { ...outfit, outfitImage: imgData };
    await db
      .update(outfitJobsTable)
      .set({ outfits: outfits as unknown[] })
      .where(eq(outfitJobsTable.jobId, jobId));

    res.json({ outfitImage: imgData, cached: false });
  } catch (err) {
    console.error("On-demand image error:", err);
    res.status(503).json({ error: "Image generation failed" });
  }
});

// ── GET /api/outfit/history ───────────────────────────────────────────────────
router.get("/outfit/history", async (_req, res) => {
  const jobs = await db
    .select()
    .from(outfitJobsTable)
    .where(eq(outfitJobsTable.status, "done"))
    .orderBy(desc(outfitJobsTable.createdAt))
    .limit(20);

  res.json(
    jobs.map((j) => ({
      jobId: j.jobId,
      status: j.status,
      prompt: j.prompt,
      outfits: stripImages((j.outfits ?? []) as unknown[]),
      error: j.error ?? null,
      createdAt: j.createdAt?.toISOString() ?? new Date().toISOString(),
    }))
  );
});

export default router;
