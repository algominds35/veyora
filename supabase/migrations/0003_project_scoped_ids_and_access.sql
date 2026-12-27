-- Showroom entity ids are unique within a development, not across all customers,
-- so two projects can both contain "floor-10". Facts a brochure omits are nullable.
-- Access policies separate reading (any member) from writing (owner, admin, editor).

alter table buildings drop constraint buildings_pkey cascade;
alter table floors drop constraint floors_pkey cascade;
alter table residences drop constraint residences_pkey cascade;
alter table rooms drop constraint rooms_pkey cascade;
alter table floor_plans drop constraint floor_plans_pkey cascade;
alter table scenes drop constraint scenes_pkey cascade;
alter table hotspots drop constraint hotspots_pkey cascade;

alter table buildings add primary key (development_id, id);
alter table floors add primary key (development_id, id);
alter table residences add primary key (development_id, id);
alter table rooms add primary key (development_id, id);
alter table floor_plans add primary key (development_id, id);
alter table scenes add primary key (development_id, id);
alter table hotspots add primary key (development_id, id);

alter table residences alter column building_id drop not null;
alter table residences alter column floor_id drop not null;
alter table residences alter column availability drop not null;

alter table floors add constraint floors_building_fk
  foreign key (development_id, building_id) references buildings (development_id, id) on delete cascade;
alter table residences add constraint residences_building_fk
  foreign key (development_id, building_id) references buildings (development_id, id) on delete cascade;
alter table residences add constraint residences_floor_fk
  foreign key (development_id, floor_id) references floors (development_id, id) on delete cascade;
alter table rooms add constraint rooms_residence_fk
  foreign key (development_id, residence_id) references residences (development_id, id) on delete cascade;
alter table floor_plans add constraint floor_plans_residence_fk
  foreign key (development_id, residence_id) references residences (development_id, id) on delete cascade;
alter table hotspots add constraint hotspots_scene_fk
  foreign key (development_id, scene_id) references scenes (development_id, id) on delete cascade;

-- leads.residence_id intentionally has no foreign key: regenerating a showroom
-- replaces its residences, and an enquiry must survive that.

-- security definer lets the membership lookup bypass the policy on
-- organization_memberships, which otherwise calls this function recursively.
create or replace function is_organization_member(target_organization_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from organization_memberships
    where organization_id = target_organization_id
      and user_id = auth.uid()::text
  );
$$;

create or replace function can_edit_organization(target_organization_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from organization_memberships
    where organization_id = target_organization_id
      and user_id = auth.uid()::text
      and role in ('owner', 'admin', 'editor')
  );
$$;

-- Published showrooms are served by the application, which returns only the
-- approved configuration. A direct table policy would expose the whole row.
drop policy if exists developments_public_published on developments;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'developments', 'buildings', 'floors', 'residences', 'rooms',
    'assets', 'floor_plans', 'scenes', 'hotspots', 'leads'
  ]
  loop
    execute format('drop policy if exists %I on %I', table_name || '_member_all', table_name);
    execute format(
      'create policy %I on %I for select using (is_organization_member(organization_id))',
      table_name || '_member_select', table_name
    );
    execute format(
      'create policy %I on %I for insert with check (can_edit_organization(organization_id))',
      table_name || '_editor_insert', table_name
    );
    execute format(
      'create policy %I on %I for update using (can_edit_organization(organization_id)) with check (can_edit_organization(organization_id))',
      table_name || '_editor_update', table_name
    );
    execute format(
      'create policy %I on %I for delete using (can_edit_organization(organization_id))',
      table_name || '_editor_delete', table_name
    );
  end loop;
end;
$$;

drop policy if exists veyora_private_member_write on storage.objects;
create policy veyora_private_editor_write on storage.objects
  for insert with check (
    bucket_id = 'veyora-private'
    and can_edit_organization(split_part(name, '/', 1))
  );
