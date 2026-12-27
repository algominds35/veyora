# Veyora

Experience property before it exists.

Veyora is an AI-powered showroom generator for luxury real estate. Phase 1 delivers the reusable rendering engine and the fictional Aurelis Residences demonstration.

Every development is rendered from a structured configuration. There is no per-project source generation.

## What Phase 1 includes

- Next.js App Router application with strict TypeScript and Tailwind CSS
- Zod showroom configuration model
- Data-driven cinematic image showroom (Mode A)
- Mode B and Mode C selection boundaries that refuse to fake panoramas or 3D from photographs
- Aurelis Residences buyer path: exterior → floor → apartment → floor plan → room → interior → book viewing
- Normalized hotspots that stay aligned when the viewport changes
- Multi-tenant identifiers and a database schema for later phases
- Honest viewing-request handling: the form does not report success while lead storage is unavailable

Later phases add uploads, AI generation, accounts, publishing, inventory, leads, and subscriptions.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and enter the Aurelis demonstration, or go directly to [http://localhost:3000/showroom/aurelis-residences](http://localhost:3000/showroom/aurelis-residences).

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

End-to-end tests need a production build, a running app, and Playwright browsers:

```bash
npx playwright install chromium
npm run build
npm run start
npm run test:e2e
```

## Environment

Copy `.env.example` to `.env.local`. Phase 1 runs without external credentials. Supabase, OpenAI, and Stripe are required only when later phases are implemented.

## Architecture

- `src/engine/schema.ts` — Zod contract for every showroom
- `src/engine/ShowroomRenderer.tsx` — one renderer for every development
- `src/engine/visualization-mode.ts` — Mode A / B / C selection
- `src/data/aurelis.ts` — fictional demonstration data on the same engine
- `src/engine/registry.ts` — Phase 1 local loader; later replaced by tenant-scoped persistence
- `supabase/migrations/0001_core_schema.sql` — multi-tenant schema for later phases

Public routes currently load preview configurations from the local registry. Draft isolation, authentication, and row-level security are prepared in the schema and will be enforced when persistence is connected.

## Demonstration limitations

Aurelis Residences is fictional. Prices, measurements, availability, floor plans, and location labels are invented for product demonstration.

Architectural imagery was generated as an original fictional waterfront tower set. Floor plans are original demonstration drawings, not surveyed documents.

Facade floor plates on the demonstration tower cannot be mapped reliably to Levels 10–12 and the penthouse, so floor selection uses the floor list. Facade floor regions are flagged for review and are not drawn as horizontal bands.

Viewing requests are validated and then rejected with a clear error because lead storage is not configured yet.

## Deployment

The app is Vercel-compatible. Set the variables from `.env.example` when later integrations are enabled, then run `npm run build`.

## Checklist

See [CHECKLIST.md](./CHECKLIST.md).
