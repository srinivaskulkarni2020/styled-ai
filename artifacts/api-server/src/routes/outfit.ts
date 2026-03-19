import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { outfitJobsTable } from "@workspace/db/schema";
import { eq, desc } from "drizzle-orm";
import { generateOutfits, type OutfitOptions } from "../lib/outfitAI.js";

const router: IRouter = Router();

const DEFAULT_PORTALS = ["Myntra", "Amazon Fashion"];
const ALL_VALID_PORTALS = ["Myntra", "Amazon Fashion", "Ajio", "Flipkart", "Nykaa Fashion", "Meesho", "H&M", "Zara"];

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

async function runJob(jobId: string, prompt: string, options: OutfitOptions): Promise<void> {
  try {
    const outfits = await generateOutfits(prompt, options);
    await db
      .update(outfitJobsTable)
      .set({ status: "done", outfits: outfits as unknown[] })
      .where(eq(outfitJobsTable.jobId, jobId));
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error(`[Job ${jobId}] Error:`, errorMsg);
    await db
      .update(outfitJobsTable)
      .set({ status: "error", error: errorMsg })
      .where(eq(outfitJobsTable.jobId, jobId));
  }
}

router.post("/outfit/start", async (req, res) => {
  const {
    prompt,
    portals,
    minRating,
    budgetMin,
    budgetMax,
    outfitCount,
  } = req.body as {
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
  res.json({
    jobId: job.jobId,
    status: job.status,
    prompt: job.prompt,
    outfits: job.outfits ?? [],
    error: job.error ?? null,
    createdAt: job.createdAt?.toISOString() ?? new Date().toISOString(),
  });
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
      outfits: j.outfits ?? [],
      error: j.error ?? null,
      createdAt: j.createdAt?.toISOString() ?? new Date().toISOString(),
    }))
  );
});

export default router;
