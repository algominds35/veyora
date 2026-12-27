-- Phase 2 persistence, structured development data, and tenant isolation.
-- Phase 1 tables were not wired to the application. They are replaced here with
-- text identifiers that match the showroom engine, plus the extra columns and
-- policies required for private projects and original asset storage.

drop table if exists hotspots cascade;
drop table if exists scenes cascade;
drop table if exists floor_plans cascade;
drop table if exists leads cascade;
drop table if exists rooms cascade;
drop table if exists residences cascade;
drop table if exists floors cascade;
drop table if exists buildings cascade;
drop table if exists assets cascade;
drop table if exists developments cascade;
drop table if exists organization_memberships cascade;
drop table if exists organizations cascade;

create table if not exists users (
  id text primary key,
  email text not null unique,
  display_name text not null,
  created_at timestamptz not null default now()
);

create table organizations (
  id text primary key,
  name text not null,
  created_at timestamptz not null default now()
);

create table organization_memberships (
  organization_id text not null references organizations(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  primary key (organization_id, user_id)
);

create table developments (
  id text primary key,
  organization_id text not null references organizations(id) on delete cascade,
  slug text not null unique,
  name text not null,
  location_label text not null default '',
  residence_count integer not null default 0,
  publication_status text not null default 'draft'
    check (publication_status in ('draft', 'preview', 'published', 'unpublished')),
  template_id text not null default 'signature',
  thumbnail_asset_id text,
  showroom_config jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table buildings (
  id text primary key,
  organization_id text not null references organizations(id) on delete cascade,
  development_id text not null references developments(id) on delete cascade,
  name text not null
);

create table floors (
  id text primary key,
  organization_id text not null references organizations(id) on delete cascade,
  development_id text not null references developments(id) on delete cascade,
  building_id text not null references buildings(id) on delete cascade,
  level integer not null,
  label text not null
);

create table residences (
  id text primary key,
  organization_id text not null references organizations(id) on delete cascade,
  development_id text not null references developments(id) on delete cascade,
  building_id text not null references buildings(id) on delete cascade,
  floor_id text not null references floors(id) on delete cascade,
  unit_number text not null,
  availability text not null,
  price numeric,
  currency text
);

create table rooms (
  id text primary key,
  organization_id text not null references organizations(id) on delete cascade,
  development_id text not null references developments(id) on delete cascade,
  residence_id text not null references residences(id) on delete cascade,
  name text not null,
  kind text not null
);

create table assets (
  id text primary key,
  organization_id text not null references organizations(id) on delete cascade,
  development_id text not null references developments(id) on delete cascade,
  kind text not null,
  storage_path text not null,
  alt text not null,
  original_filename text,
  mime_type text,
  byte_size integer,
  checksum_sha256 text,
  created_at timestamptz not null default now()
);

create table floor_plans (
  id text primary key,
  organization_id text not null references organizations(id) on delete cascade,
  development_id text not null references developments(id) on delete cascade,
  residence_id text not null references residences(id) on delete cascade,
  asset_id text not null references assets(id),
  level_label text not null
);

create table scenes (
  id text primary key,
  organization_id text not null references organizations(id) on delete cascade,
  development_id text not null references developments(id) on delete cascade,
  scene_type text not null,
  visualization_mode text not null,
  media_asset_id text references assets(id),
  payload jsonb not null default '{}'::jsonb
);

create table hotspots (
  id text primary key,
  organization_id text not null references organizations(id) on delete cascade,
  development_id text not null references developments(id) on delete cascade,
  scene_id text not null references scenes(id) on delete cascade,
  label text not null,
  x numeric not null check (x >= 0 and x <= 1),
  y numeric not null check (y >= 0 and y <= 1),
  polygon jsonb,
  target jsonb not null default '{}'::jsonb
);

create table leads (
  id text primary key,
  organization_id text not null references organizations(id) on delete cascade,
  development_id text not null references developments(id) on delete cascade,
  residence_id text references residences(id),
  name text not null,
  email text not null,
  intent text not null,
  created_at timestamptz not null default now()
);

create index developments_organization_id_idx on developments (organization_id);
create index residences_development_id_idx on residences (development_id);
create index assets_development_id_idx on assets (development_id);
create index leads_development_id_idx on leads (development_id);

alter table users enable row level security;
alter table organizations enable row level security;
alter table organization_memberships enable row level security;
alter table developments enable row level security;
alter table buildings enable row level security;
alter table floors enable row level security;
alter table residences enable row level security;
alter table rooms enable row level security;
alter table assets enable row level security;
alter table floor_plans enable row level security;
alter table scenes enable row level security;
alter table hotspots enable row level security;
alter table leads enable row level security;

create or replace function is_organization_member(target_organization_id text)
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from organization_memberships
    where organization_id = target_organization_id
      and user_id = auth.uid()::text
  );
$$;

create policy users_self_select on users
  for select using (id = auth.uid()::text);

create policy organizations_member_select on organizations
  for select using (is_organization_member(id));

create policy memberships_member_select on organization_memberships
  for select using (is_organization_member(organization_id));

create policy developments_member_all on developments
  for all using (is_organization_member(organization_id))
  with check (is_organization_member(organization_id));

create policy developments_public_published on developments
  for select using (publication_status = 'published');

create policy buildings_member_all on buildings
  for all using (is_organization_member(organization_id))
  with check (is_organization_member(organization_id));

create policy floors_member_all on floors
  for all using (is_organization_member(organization_id))
  with check (is_organization_member(organization_id));

create policy residences_member_all on residences
  for all using (is_organization_member(organization_id))
  with check (is_organization_member(organization_id));

create policy rooms_member_all on rooms
  for all using (is_organization_member(organization_id))
  with check (is_organization_member(organization_id));

create policy assets_member_all on assets
  for all using (is_organization_member(organization_id))
  with check (is_organization_member(organization_id));

create policy floor_plans_member_all on floor_plans
  for all using (is_organization_member(organization_id))
  with check (is_organization_member(organization_id));

create policy scenes_member_all on scenes
  for all using (is_organization_member(organization_id))
  with check (is_organization_member(organization_id));

create policy hotspots_member_all on hotspots
  for all using (is_organization_member(organization_id))
  with check (is_organization_member(organization_id));

create policy leads_member_all on leads
  for all using (is_organization_member(organization_id))
  with check (is_organization_member(organization_id));

insert into storage.buckets (id, name, public)
values ('veyora-private', 'veyora-private', false)
on conflict (id) do nothing;

create policy veyora_private_member_read on storage.objects
  for select using (
    bucket_id = 'veyora-private'
    and is_organization_member(split_part(name, '/', 1))
  );

create policy veyora_private_member_write on storage.objects
  for insert with check (
    bucket_id = 'veyora-private'
    and is_organization_member(split_part(name, '/', 1))
  );
