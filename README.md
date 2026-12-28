# Veyora

Veyora turns property brochures, renders, photographs and floor plans into interactive showrooms for luxury real estate.

**Upload → Generate → Review → Publish.** Every showroom is a validated configuration drawn by one shared renderer. There is no per-property code.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000/projects](http://localhost:3000/projects), choose a workspace, and drop a brochure into **Create New Showroom**. Three samples are in `fixtures/brochures`.

There is no registration or login yet: anyone who can open the app can choose any workspace. Do not put customer material on a public deployment until accounts are in place.

The fictional Aurelis Residences demonstration is at [/showroom/aurelis-residences](http://localhost:3000/showroom/aurelis-residences). Its prices, measurements, plans and images are invented.

Every showroom uses the same renderer in `src/engine`. Floors and apartments can be selected on a building only where a `floor_explorer` scene has regions marked `verified`; otherwise buyers use the lists. Rooms are pictures joined by hotspots. A 360° view is offered only for an uploaded equirectangular picture, and a 3D view only for an uploaded GLB or glTF model.

## How it works

1. **Upload.** PDF, JPG, PNG, WebP, CSV, Excel, GLB and glTF. Originals are stored privately.
2. **Generate.** `src/generation` reads text, embedded images, floor plans and inventory, matches them to rooms and residences, and assembles a configuration. One showroom is generated at a time per server process.
3. **Review.** Missing or uncertain information is listed beside the live showroom and can be fixed in place. Every fact keeps its source page and confidence. Missing facts stay empty; nothing is filled in. Corrections survive regeneration.
4. **Publish.** The draft is copied to a numbered version at `/showroom/{name}`. Later edits stay private until the next publish. Earlier versions can be made live again. The address never changes after the first publish.
5. **Hear from buyers.** Viewing requests and enquiries sent from a published showroom are stored and listed under **Enquiries** on the project. Nobody is notified by email yet.

Buyers can load only the images used by the live version. Brochures, inventories and unused images are never public.

Set `OPENAI_API_KEY` to add image understanding and scanned brochures (`OPENAI_MODEL` overrides the default model). AI answers count as supported only when the cited page contains them. It also suggests outlines for buildings and floors and details worth pointing out in interiors; buyers see those only after the customer approves them. Without a key, generation uses document text, captions and file names, and asks the customer about the rest.

With or without a key, the server recognises what brochure pictures show and reads room names in plans that are only pictures. The two models (about 94 MB) are downloaded once into the data directory and their checksums are verified. An amenity seen in a picture is offered to buyers only when the brochure mentions it nearby. Set `VEYORA_PICTURE_RECOGNITION=off` to switch this off; the automated tests do.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser tests need a production build. They start their own server on port 3100 with a temporary data directory.

## Environment

Copy `.env.example` to `.env.local`. Everything is optional for local use.

- `NEXT_PUBLIC_SITE_URL` is the address used in showroom links, QR codes and link previews. Without it, the address of the current request is used.
- `VEYORA_SESSION_SECRET` signs the workspace cookie. If it is empty, a local secret is created in `.data/session-secret`.

Without Supabase, projects and files are stored under `.data/`. That suits development and a single server process, not several.

To use Supabase, set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` together, then apply every file in `supabase/migrations` in order, followed by `supabase/seed.sql`. `0002_phase2_persistence.sql` drops and recreates every table, so use it only on a new project. If only some of the variables are set, the app refuses to start.

## Code map

- `src/engine` — configuration schema, templates and the renderer
- `src/generation` — reading, matching, assembly, review rules and customer corrections
- `src/publishing` — what buyers are allowed to receive
- `src/workspace`, `src/app/projects/workspace` — state and screens of the creation flow
- `src/persistence` — local and Supabase stores
- `src/app/api` — authorized endpoints

Progress is tracked in [CHECKLIST.md](./CHECKLIST.md).
