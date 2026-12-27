-- Publishing copies the approved draft into published_config, so later edits
-- stay private until the next publish. Every published copy is kept.

alter table developments add column published_config jsonb;
alter table developments add column published_version integer;
alter table developments add column published_at timestamptz;

update developments
  set published_config = showroom_config, published_version = 1, published_at = updated_at
  where publication_status = 'published';

-- Removed files are hidden rather than deleted: a live version may still show them.
alter table assets add column removed_at timestamptz;

create table publications (
  organization_id text not null references organizations(id) on delete cascade,
  development_id text not null references developments(id) on delete cascade,
  version integer not null,
  config jsonb not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  primary key (development_id, version)
);

alter table publications enable row level security;
create policy publications_member_select on publications
  for select using (is_organization_member(organization_id));

create or replace function publish_development(
  target_organization_id text,
  target_development_id text,
  new_config jsonb,
  publisher_id text
)
returns setof developments
language plpgsql
set search_path = public
as $$
declare
  row developments;
begin
  update developments
    set publication_status = 'published',
      published_config = new_config,
      published_version = coalesce(published_version, 0) + 1,
      published_at = now(),
      updated_at = now()
    where id = target_development_id and organization_id = target_organization_id
    returning * into row;
  if not found then
    return;
  end if;
  insert into publications (organization_id, development_id, version, config, created_by)
    values (target_organization_id, target_development_id, row.published_version, new_config, publisher_id);
  return next row;
end;
$$;

-- Only the application server publishes, after checking the review list.
revoke execute on function publish_development(text, text, jsonb, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function publish_development(text, text, jsonb, text) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function publish_development(text, text, jsonb, text) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function publish_development(text, text, jsonb, text) to service_role;
  end if;
end;
$$;
