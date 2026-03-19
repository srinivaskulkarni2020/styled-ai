import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { outfitJobsTable } from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";
import {
  generateOutfitStructures,
  generatePortalProductsForOutfit,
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
  try {
    // ── Phase 1: Fast outfit structure (~4-6s) ──────────────────────────────
    console.log(`[Job ${jobId}] Phase 1: generating outfit structure…`);
    const outfits = await generateOutfitStructures(prompt, options);

    // Mark done immediately — client can show outfit cards right away
    await db
      .update(outfitJobsTable)
      .set({ status: "done", outfits: outfits as unknown[] })
      .where(eq(outfitJobsTable.jobId, jobId));

    console.log(`[Job ${jobId}] Phase 1 done. Starting background phases…`);

    // ── Phase 2a: Portal products (background) ──────────────────────────────
    // Each outfit's items currently have portalProducts: []
    // Run product generation per outfit in parallel, then update DB
    const addProducts = (async () => {
      try {
        const withProducts = await Promise.all(
          outfits.map((outfit) =>
            generatePortalProductsForOutfit(outfit as Record<string, unknown>, options).catch((err) => {
              console.error(`[Job ${jobId}] Product gen error:`, err);
              return outfit as Record<string, unknown>;
            })
          )
        );
        // Preserve any images already in the DB row
        const current = await db.select().from(outfitJobsTable).where(eq(outfitJobsTable.jobId, jobId)).limit(1);
        const storedOutfits = (current[0]?.outfits ?? []) as Record<string, unknown>[];
        const merged = withProducts.map((o, i) => ({
          ...o,
          outfitImage: storedOutfits[i]?.outfitImage,
        }));
        await db
          .update(outfitJobsTable)
          .set({ outfits: merged as unknown[] })
          .where(eq(outfitJobsTable.jobId, jobId));
        console.log(`[Job ${jobId}] Portal products added.`);
      } catch (err) {
        console.error(`[Job ${jobId}] Products phase error:`, err);
      }
    })();

    // ── Phase 2b: AI images (background) ────────────────────────────────────
    const addImages = (async () => {
      try {
        const imagesMap: Record<number, string> = {};
        await Promise.all(
          outfits.map(async (outfit, idx) => {
            const imagePrompt = (outfit as Record<string, unknown>).imagePrompt as string | undefined;
            if (imagePrompt) {
              const img = await generateOutfitImage(imagePrompt);
              if (img) imagesMap[idx] = img;
            }
          })
        );
        if (Object.keys(imagesMap).length > 0) {
          const current = await db.select().from(outfitJobsTable).where(eq(outfitJobsTable.jobId, jobId)).limit(1);
          const stored = (current[0]?.outfits ?? []) as Record<string, unknown>[];
          const withImgs = stored.map((o, i) => ({
            ...o,
            outfitImage: imagesMap[i] ?? o.outfitImage,
          }));
          await db
            .update(outfitJobsTable)
            .set({ outfits: withImgs as unknown[] })
            .where(eq(outfitJobsTable.jobId, jobId));
          console.log(`[Job ${jobId}] Images added.`);
        }
      } catch (err) {
        console.error(`[Job ${jobId}] Image phase error:`, err);
      }
    })();

    // Let both background phases run without blocking
    Promise.all([addProducts, addImages]).catch(console.error);
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error(`[Job ${jobId}] Fatal error:`, errorMsg);
    await db
      .update(outfitJobsTable)
      .set({ status: "error", error: errorMsg })
      .where(eq(outfitJobsTable.jobId, jobId));
  }
}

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

  res.json({
    jobId: job.jobId,
    status: job.status,
    prompt: job.prompt,
    outfits: stripImages(rawOutfits),
    error: job.error ?? null,
    createdAt: job.createdAt?.toISOString() ?? new Date().toISOString(),
  });
});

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

  if (!outfit?.outfitImage) {
    res.status(404).json({ error: "Image not available yet" });
    return;
  }

  res.json({ outfitImage: outfit.outfitImage });
});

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
