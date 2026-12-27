-- Generation: the property model, background jobs, and extracted media.

alter table developments add column property_model jsonb;

alter table assets add column source_asset_id text references assets(id) on delete cascade;
alter table assets add column source_page integer;
create unique index assets_checksum_idx on assets (development_id, checksum_sha256)
  where checksum_sha256 <> '';

create table generation_jobs (
  id text primary key,
  organization_id text not null references organizations(id) on delete cascade,
  development_id text not null references developments(id) on delete cascade,
  status text not null check (status in ('running', 'succeeded', 'failed')),
  stage text not null,
  detail text not null default '',
  method text not null default 'rules' check (method in ('rules', 'ai')),
  error text,
  usage jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);

create unique index generation_jobs_one_running_idx on generation_jobs (development_id)
  where status = 'running';
create index generation_jobs_latest_idx on generation_jobs (development_id, created_at desc);

alter table generation_jobs enable row level security;
create policy generation_jobs_member_select on generation_jobs
  for select using (is_organization_member(organization_id));

-- The showroom configuration is the single source of truth. These tables are
-- rebuilt from it in the same transaction, so they can be queried but never
-- disagree with what buyers see. Media may live outside the assets table
-- (bundled demonstration files), so those references are not enforced here.
alter table floor_plans drop constraint if exists floor_plans_asset_id_fkey;
alter table scenes drop constraint if exists scenes_media_asset_id_fkey;

create or replace function sync_development_structure()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  config jsonb := new.showroom_config;
  org text := new.organization_id;
begin
  if tg_op = 'UPDATE' and config is not distinct from old.showroom_config then
    return new;
  end if;

  delete from hotspots where development_id = new.id;
  delete from scenes where development_id = new.id;
  delete from floor_plans where development_id = new.id;
  delete from rooms where development_id = new.id;
  delete from residences where development_id = new.id;
  delete from floors where development_id = new.id;
  delete from buildings where development_id = new.id;
  if config is null then
    return new;
  end if;

  insert into buildings (id, organization_id, development_id, name)
    select item->>'id', org, new.id, item->>'name'
    from jsonb_array_elements(config->'buildings') item;
  insert into floors (id, organization_id, development_id, building_id, level, label)
    select item->>'id', org, new.id, item->>'buildingId', (item->>'level')::integer, item->>'label'
    from jsonb_array_elements(config->'floors') item;
  insert into residences (id, organization_id, development_id, building_id, floor_id, unit_number, availability, price, currency)
    select item->>'id', org, new.id, item->>'buildingId', item->>'floorId', item->>'unitNumber',
      item->>'availability', (item->>'price')::numeric, item->>'currency'
    from jsonb_array_elements(config->'residences') item;
  insert into rooms (id, organization_id, development_id, residence_id, name, kind)
    select item->>'id', org, new.id, item->>'residenceId', item->>'name', item->>'kind'
    from jsonb_array_elements(config->'rooms') item;
  insert into floor_plans (id, organization_id, development_id, residence_id, asset_id, level_label)
    select item->>'id', org, new.id, item->>'residenceId', item->>'assetId', item->>'levelLabel'
    from jsonb_array_elements(config->'floorPlans') item;
  insert into scenes (id, organization_id, development_id, scene_type, visualization_mode, media_asset_id, payload)
    select item->>'id', org, new.id, item->>'type', item->>'visualizationMode', item->>'mediaAssetId',
      jsonb_build_object('title', item->>'title')
    from jsonb_array_elements(config->'scenes') item;
  insert into hotspots (id, organization_id, development_id, scene_id, label, x, y, polygon, target)
    select spot->>'id', org, new.id, scene->>'id', spot->>'label',
      (spot->'position'->>'x')::numeric, (spot->'position'->>'y')::numeric, spot->'polygon', spot->'target'
    from jsonb_array_elements(config->'scenes') scene,
      jsonb_array_elements(scene->'hotspots') spot;
  return new;
end;
$$;

create trigger developments_sync_structure
  after insert or update of showroom_config on developments
  for each row execute function sync_development_structure();
