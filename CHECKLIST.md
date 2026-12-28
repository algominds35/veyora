# Veyora implementation checklist

## Phase 1 — Showroom engine and flagship demonstration

- [x] Next.js App Router, strict TypeScript, Tailwind CSS
- [x] Zod development and showroom configuration model
- [x] Data-driven renderer shared by every showroom
- [x] Mode A cinematic image-based showroom
- [x] Panorama and 3D assets are recognised, never faked; image exploration is used until each viewer exists
- [x] Fictional Aurelis Residences demonstration on the same engine
- [x] Buyer path: exterior → floor → apartment → floor plan → room → interior → book viewing
- [x] Normalized hotspots aligned on resize
- [x] Desktop, tablet, and mobile layouts
- [x] Fictional specifications labelled
- [x] Floors and apartments selectable on the building where their regions are verified; lists everywhere else
- [x] Room regions on plans, doorways between rooms, camera movement, drag to look around
- [x] README, environment example, and multi-tenant schema foundation

## Phase 2 — Projects, uploads, persistence

- [x] Customer projects and structured development records
- [x] Multiple independent developments per workspace
- [x] Projects dashboard with Create New Showroom
- [x] Project cards with thumbnail, name, location, residence count, status, Edit, Preview, Publish
- [x] Validated uploads with progress and recoverable errors
- [x] Original files stored privately
- [x] Local persistence when Supabase credentials are missing
- [x] Supabase integration boundary, migrations, and seed data
- [x] Tenant-scoped reads and writes
- [x] Drafts hidden from public showroom routes

## Phase 3 — AI processing

- [x] PDF extraction and image classification (visual classification needs an OpenAI key; not yet run against the live API)
- [x] Automatic showroom generation with validation and review flags

## Phase 4 — Creation wizard

- [x] Upload → Generate → Review → Publish
- [x] Review checklist for missing or uncertain information, with fixes in place

## Phase 5 — Editing, inventory, leads, publishing

- [x] Optional editing of details, residences, images, plans and style
- [ ] Drawing and verifying floor and apartment regions on a customer's own building
- [ ] Advanced editor: scene order, undo and redo
- [ ] Live inventory
- [ ] Lead capture that reports success only after a confirmed save
- [x] Versioned publishing, private preview, unpublishing, link, QR code and embed code
- [ ] Custom domains

## Phase 6 — Accounts, admin, subscriptions

- [ ] Multi-tenant authentication and authorization
- [ ] Super-admin workspace
- [ ] Stripe subscriptions and server-side plan limits

## Phase 7 — Analytics and presentation

- [ ] Real analytics events
- [ ] Agency features
- [ ] Social presentation mode

## Phase 8 — Hardening

- [ ] End-to-end acceptance tests A–J
- [ ] Performance, security, and deployment verification
