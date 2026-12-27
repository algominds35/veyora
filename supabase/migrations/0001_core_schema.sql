-- Phase 1 architecture for later persistence.
-- These tables are not wired to the application yet.
-- Every private row is tenant-scoped by organization_id.

create extension if not exists "pgcrypto";

create table if not exists organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists organization_memberships (
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null,
  role text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  primary key (organization_id, user_id)
);

create table if not exists developments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  slug text not null unique,
  name text not null,
  publication_status text not null default 'draft',
  template_id text not null default 'signature',
  showroom_config jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists buildings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  development_id uuid not null references developments(id) on delete cascade,
  name text not null
);

create table if not exists floors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  development_id uuid not null references developments(id) on delete cascade,
  building_id uuid not null references buildings(id) on delete cascade,
  level integer not null,
  label text not null
);

create table if not exists residences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  development_id uuid not null references developments(id) on delete cascade,
  building_id uuid not null references buildings(id) on delete cascade,
  floor_id uuid not null references floors(id) on delete cascade,
  unit_number text not null,
  availability text not null,
  price numeric,
  currency text
);

create table if not exists rooms (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  development_id uuid not null references developments(id) on delete cascade,
  residence_id uuid not null references residences(id) on delete cascade,
  name text not null,
  kind text not null
);

create table if not exists assets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  development_id uuid not null references developments(id) on delete cascade,
  kind text not null,
  storage_path text not null,
  alt text not null
);

create table if not exists floor_plans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  development_id uuid not null references developments(id) on delete cascade,
  residence_id uuid not null references residences(id) on delete cascade,
  asset_id uuid not null references assets(id),
  level_label text not null
);

create table if not exists scenes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  development_id uuid not null references developments(id) on delete cascade,
  scene_type text not null,
  visualization_mode text not null,
  media_asset_id uuid references assets(id),
  payload jsonb not null default '{}'::jsonb
);

create table if not exists hotspots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  development_id uuid not null references developments(id) on delete cascade,
  scene_id uuid not null references scenes(id) on delete cascade,
  label text not null,
  x numeric not null check (x >= 0 and x <= 1),
  y numeric not null check (y >= 0 and y <= 1),
  polygon jsonb,
  target jsonb not null default '{}'::jsonb
);

create table if not exists leads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  development_id uuid not null references developments(id) on delete cascade,
  residence_id uuid references residences(id),
  name text not null,
  email text not null,
  intent text not null,
  created_at timestamptz not null default now()
);

create index if not exists developments_organization_id_idx on developments (organization_id);
create index if not exists residences_development_id_idx on residences (development_id);
create index if not exists leads_development_id_idx on leads (development_id);
