# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Styld.ai — India's AI Fashion Assistant mobile app built with Expo React Native.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **AI**: Anthropic Claude (via Replit AI Integrations)
- **Mobile**: Expo React Native (Expo Router)

## App

**Styld.ai** — India's AI Fashion Assistant
- Describe your style and occasion
- Claude AI generates personalized outfit recommendations
- Products from Myntra and Amazon Fashion
- History of past outfit lookups

### Screens
- **Home**: Style prompt input with example prompts
- **Results**: Polling-based outfit display with product cards
- **History**: Past outfit generations

## Structure

```text
artifacts-monorepo/
├── artifacts/
│   ├── api-server/         # Express API server
│   │   └── src/
│   │       ├── lib/outfitAI.ts     # Claude AI outfit generation
│   │       └── routes/outfit.ts    # Outfit API endpoints
│   └── mobile/             # Expo React Native app
│       └── app/
│           ├── (tabs)/
│           │   ├── index.tsx   # Home / search screen
│           │   └── history.tsx # History screen
│           └── results.tsx     # Results/polling screen
├── lib/
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas
│   ├── db/                 # Drizzle ORM schema + DB connection
│   │   └── src/schema/outfitJobs.ts  # outfit_jobs table
│   └── integrations-anthropic-ai/    # Anthropic AI client
```

## API Endpoints

- `POST /api/outfit/start` — Start outfit generation job
- `GET /api/outfit/poll/:jobId` — Poll job status
- `GET /api/outfit/history` — Get completed outfit history

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json` which sets `composite: true`. The root `tsconfig.json` lists all packages as project references.

## Root Scripts

- `pnpm run build` — runs `typecheck` first, then recursively runs `build` in all packages
- `pnpm run typecheck` — runs `tsc --build --emitDeclarationOnly`

## Database

The `outfit_jobs` table stores all outfit generation jobs with status tracking (`analyzing`, `done`, `error`).

Production migrations: `pnpm --filter @workspace/db run push`

## AI Integration

Uses Replit AI Integrations for Anthropic Claude (`claude-sonnet-4-6`). No user API key needed — billed to Replit credits.

Env vars auto-provisioned: `AI_INTEGRATIONS_ANTHROPIC_BASE_URL`, `AI_INTEGRATIONS_ANTHROPIC_API_KEY`
