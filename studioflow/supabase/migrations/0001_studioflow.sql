-- StudioFlow AI — initial schema (Supabase / Postgres)
-- Run in the Supabase SQL editor or with `supabase db push`.
-- Multi-tenant ready: every row carries studio_id. The Next.js server uses the
-- service-role key (bypasses RLS); RLS policies below are for future direct
-- client access with Supabase Auth (studio members).

create table if not exists sf_studios (
  id text primary key,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists sf_studio_members (
  studio_id text not null references sf_studios(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','editor','viewer')),
  primary key (studio_id, user_id)
);

create table if not exists sf_brands (
  studio_id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists sf_projects (
  id text primary key,
  studio_id text not null,
  name text not null,
  category text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  data jsonb not null
);
create index if not exists sf_projects_studio on sf_projects (studio_id, updated_at desc);

create table if not exists sf_media (
  id text primary key,
  studio_id text not null,
  project_id text not null references sf_projects(id) on delete cascade,
  kind text not null check (kind in ('photo','video','audio')),
  original_key text not null,
  created_at timestamptz not null default now(),
  data jsonb not null
);
create index if not exists sf_media_project on sf_media (studio_id, project_id);

create table if not exists sf_contents (
  id text primary key,
  studio_id text not null,
  project_id text not null references sf_projects(id) on delete cascade,
  type text not null,
  status text not null default 'draft',
  scheduled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  data jsonb not null
);
create index if not exists sf_contents_studio on sf_contents (studio_id, updated_at desc);

create table if not exists sf_renders (
  id text primary key,
  studio_id text not null,
  content_id text not null references sf_contents(id) on delete cascade,
  status text not null,
  created_at timestamptz not null default now(),
  data jsonb not null
);
create index if not exists sf_renders_content on sf_renders (studio_id, content_id);

-- Row level security (future: browser access with Supabase Auth)
alter table sf_studios enable row level security;
alter table sf_studio_members enable row level security;
alter table sf_brands enable row level security;
alter table sf_projects enable row level security;
alter table sf_media enable row level security;
alter table sf_contents enable row level security;
alter table sf_renders enable row level security;

create or replace function sf_is_member(s text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from sf_studio_members m where m.studio_id = s and m.user_id = auth.uid());
$$;

do $$
declare t text;
begin
  foreach t in array array['sf_brands','sf_projects','sf_media','sf_contents','sf_renders'] loop
    execute format('drop policy if exists %I on %I', t || '_member', t);
    execute format('create policy %I on %I for all using (sf_is_member(studio_id)) with check (sf_is_member(studio_id))', t || '_member', t);
  end loop;
end $$;

drop policy if exists sf_members_self on sf_studio_members;
create policy sf_members_self on sf_studio_members for select using (user_id = auth.uid());
drop policy if exists sf_studios_member on sf_studios;
create policy sf_studios_member on sf_studios for select using (sf_is_member(id));

-- Private storage bucket for originals, derived images, logos and rendered videos.
insert into storage.buckets (id, name, public)
values ('studioflow', 'studioflow', false)
on conflict (id) do nothing;

insert into sf_studios (id, name) values ('default', 'Bless Lens Photography') on conflict (id) do nothing;
