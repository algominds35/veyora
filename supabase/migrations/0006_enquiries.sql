-- Enquiries and viewing requests sent by buyers from a published showroom.

create table enquiries (
  id text primary key,
  organization_id text not null references organizations(id) on delete cascade,
  development_id text not null references developments(id) on delete cascade,
  intent text not null check (intent in ('viewing', 'enquiry')),
  residence_name text,
  name text not null,
  email text not null,
  phone text,
  preferred_date date,
  message text,
  created_at timestamptz not null default now()
);

create index enquiries_latest_idx on enquiries (development_id, created_at desc);

-- Written only by the application server, which checks that the showroom is live.
alter table enquiries enable row level security;
create policy enquiries_member_select on enquiries
  for select using (is_organization_member(organization_id));
