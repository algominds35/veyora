-- Demo workspaces used when Supabase is configured.
-- Full customer registration arrives in Phase 6. These identities exist so
-- tenant isolation can be enforced from Phase 2 onward.

insert into users (id, email, display_name)
values
  ('user-harbour-owner', 'harbour@veyora.local', 'Harbour Atelier'),
  ('user-northline-owner', 'northline@veyora.local', 'Northline Studio')
on conflict (id) do nothing;

insert into organizations (id, name)
values
  ('org-veyora-demo', 'Harbour Atelier'),
  ('org-northline-studio', 'Northline Studio')
on conflict (id) do nothing;

insert into organization_memberships (organization_id, user_id, role)
values
  ('org-veyora-demo', 'user-harbour-owner', 'owner'),
  ('org-northline-studio', 'user-northline-owner', 'owner')
on conflict (organization_id, user_id) do nothing;
