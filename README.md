# Veyora

Experience property before it exists.

Veyora is an AI-powered showroom generator for luxury real estate. Phase 1 delivered the reusable rendering engine and the fictional Aurelis Residences demonstration. Phase 2 adds customer projects, structured development records, validated uploads, and persistent storage.

Every development is rendered from a structured configuration. There is no per-project source generation.

## What Phase 2 includes

- Projects dashboard with **Create New Showroom** as the main action
- Independent developments per workspace, using the same data model and renderer
- Project cards with thumbnail, name, location, residence count, draft or published status, and Edit, Preview, Publish
- Validated uploads for PDF, JPG, PNG, WebP, CSV, XLSX, GLB, and glTF, with progress and retryable errors
- Original files stored privately and served only after an authorization check
- Tenant isolation: one workspace cannot read another workspace's private projects or assets
- Local disk persistence when Supabase credentials are missing, so projects and files survive refresh
- Supabase integration boundary, migrations, row-level security, and a private storage bucket

The Aurelis demonstration remains available at `/showroom/aurelis-residences`.

Later phases add AI generation, the four-step wizard, accounts, inventory editing, leads, and subscriptions.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), then **Open projects**. Choose a workspace:

- Harbour Atelier — includes the Aurelis demonstration project
- Northline Studio — empty workspace used to confirm isolation

Create a showroom, upload materials, refresh the page, and confirm the draft and files are still there.

Aurelis remains at [http://localhost:3000/showroom/aurelis-residences](http://localhost:3000/showroom/aurelis-residences).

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

Copy `.env.example` to `.env.local`.

Phase 2 runs without Supabase. In that case projects and original uploads are stored under `.data/` on the server. Saves are real disk writes. The app does not report a successful save unless the write completed.

To use Supabase instead, set all of:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Then apply:

1. `supabase/migrations/0001_core_schema.sql`
2. `supabase/migrations/0002_phase2_persistence.sql` (drops and recreates every table; for a new project only)
3. `supabase/migrations/0003_project_scoped_ids_and_access.sql`
4. `supabase/migrations/0004_generation.sql`
5. `supabase/seed.sql`

If only some Supabase variables are set, the app refuses to start the store rather than silently mixing backends.

`VEYORA_SESSION_SECRET` signs the workspace cookie. If it is empty, a local secret is created in `.data/session-secret`.

OpenAI and Stripe remain unused until later phases.

## Architecture

- `src/engine/schema.ts` — Zod contract for every showroom
- `src/engine/ShowroomRenderer.tsx` — one renderer for every development
- `src/engine/registry.ts` — public loader; Aurelis stays local, other published slugs come from persistence
- `src/persistence/` — local or Supabase project repository
- `src/storage/validate-upload.ts` — type, size, and file-signature checks
- `src/app/projects/` — dashboard, create, edit, upload, and preview
- `src/app/api/` — session, projects, uploads, and tenant-scoped asset reads
- `supabase/migrations/0002_phase2_persistence.sql` — structured tables, RLS, and private storage
- `supabase/migrations/0003_project_scoped_ids_and_access.sql` — ids scoped to a development, nullable unknown facts, viewer/editor policies

Public showroom routes never return drafts. Private asset routes require the current workspace membership.

## Demonstration limitations

Aurelis Residences is fictional. Prices, measurements, availability, floor plans, and location labels are invented for product demonstration.

Architectural imagery was generated as an original fictional waterfront tower set. Floor plans are original demonstration drawings, not surveyed documents.

A new draft can store uploads, but it cannot be published until it has a complete showroom configuration. Automatic generation is Phase 3. Publish on an incomplete draft returns a clear error and does not change the public site.

Full registration and login arrive in Phase 6. Phase 2 uses isolated local workspaces so authorization can be enforced now.

Viewing requests are validated and then rejected with a clear error because lead storage is not configured yet.

## Deployment

The app is Vercel-compatible. Local disk persistence is for development and single-server previews. Use Supabase for a durable multi-instance deployment. Set the variables from `.env.example`, apply the migrations, then run `npm run build`.

## Checklist

See [CHECKLIST.md](./CHECKLIST.md).

## Showroom generation

`src/generation` turns uploads into a showroom without any per-property code:

1. **Read** PDF text, embedded images and floor-plan drawings, plus CSV and Excel inventory.
2. **Match** captions, headings and file names to rooms, residences and amenities.
3. **Assemble** one validated showroom configuration from the property model.

Every fact keeps its source page and confidence. Missing facts stay empty and appear in the review list; customer corrections survive regeneration.

Set `OPENAI_API_KEY` to add image understanding and scanned brochures (`OPENAI_MODEL` overrides the default model). AI answers count as supported only when the cited page contains them. Without a key, generation uses document text, captions and file names, and asks the customer about the rest.

Sample brochures live in `fixtures/brochures`. Rebuild them with `node scripts/build-sample-brochures.mjs`.
