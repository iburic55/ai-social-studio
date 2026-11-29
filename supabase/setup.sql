-- AI Social Studio · Supabase setup (migracije 0001–0003 zajedno). Zalijepi u Supabase → SQL Editor → Run.

-- ===== supabase/migrations/0001_init.sql =====
-- AI Social Studio 2.0 — initial schema
-- Column names are the snake_case form of the Zod schemas in src/lib/domain/schemas.ts.
-- Nested structures are jsonb. Tenant isolation is enforced with RLS:
-- a user sees only brands/campaigns they own and rows that belong to them.

create extension if not exists pgcrypto;

-- ───────────── users (profile mirror of auth.users) ─────────────
create table if not exists public.users (
  id text primary key,
  email text not null,
  name text not null default '',
  role text not null default 'owner' check (role in ('owner','editor','reviewer')),
  created_at timestamptz not null default now()
);

-- ───────────── brands ─────────────
create table if not exists public.brands (
  id text primary key,
  owner_id text not null,
  name text not null,
  instagram_handle text not null default '',
  website text not null default '',
  market text not null default 'Hrvatska',
  language text not null default 'hr',
  target_audience text not null default '',
  products_text text not null default '',
  campaign_goal text not null default '',
  tone_of_voice text not null default '',
  competitors jsonb not null default '[]',
  visual_references jsonb not null default '[]',
  avoid_words jsonb not null default '[]',
  brand_hashtags jsonb not null default '[]',
  palette jsonb not null default '{}',
  intelligence jsonb,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists brands_owner_idx on public.brands(owner_id);

create table if not exists public.products (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  name text not null,
  url text not null default '',
  sku text not null default '',
  selected_variant_sku text not null default '',
  selected_variant_name text not null default '',
  ean text not null default '',
  description text not null default '',
  composition text not null default '',
  usage text not null default '',
  serving_size text not null default '',
  nutrition jsonb not null default '[]',
  nutrition_scope text not null default '',
  variants jsonb not null default '[]',
  price jsonb,
  official_image_urls jsonb not null default '[]',
  facts jsonb not null default '[]',
  conflicts jsonb not null default '[]',
  research_status text not null default 'not_researched',
  researched_at timestamptz,
  source_ids jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_brand_idx on public.products(brand_id);

create table if not exists public.brand_assets (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  product_id text references public.products(id) on delete set null,
  kind text not null check (kind in ('logo','packshot','photo','document','reference','generated')),
  file_name text not null,
  mime_type text not null,
  size_bytes integer not null,
  storage_path text not null,
  width integer,
  height integer,
  official boolean not null default false,
  source_url text,
  sha256 text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists brand_assets_brand_idx on public.brand_assets(brand_id);

-- ───────────── campaigns ─────────────
create table if not exists public.campaigns (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  owner_id text not null,
  name text not null,
  brief jsonb not null,
  product_ids jsonb not null default '[]',
  status text not null default 'draft' check (status in ('draft','in_progress','in_review','ready_to_publish','demo_ready')),
  stages jsonb not null default '{}',
  is_demo boolean not null default false,
  demo_disclaimer text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists campaigns_owner_idx on public.campaigns(owner_id);

create table if not exists public.sources (
  id text primary key,
  brand_id text not null references public.brands(id) on delete cascade,
  campaign_id text references public.campaigns(id) on delete cascade,
  url text not null,
  title text not null default '',
  kind text not null,
  fetch_status text not null default 'not_fetched',
  http_status integer,
  fetched_at timestamptz,
  content_hash text not null default '',
  excerpt text not null default '',
  error text not null default '',
  verification text not null default 'needs_review',
  created_at timestamptz not null default now()
);
create index if not exists sources_brand_idx on public.sources(brand_id);

create table if not exists public.stage_runs (
  id text primary key,
  campaign_id text not null references public.campaigns(id) on delete cascade,
  stage text not null,
  status text not null,
  mode text not null,
  provider text not null,
  model text not null default '',
  input_hash text not null default '',
  input jsonb,
  output jsonb,
  error text not null default '',
  attempts integer not null default 1,
  prompt_ids jsonb not null default '[]',
  warnings jsonb not null default '[]',
  started_at timestamptz not null,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists stage_runs_campaign_idx on public.stage_runs(campaign_id, stage);

create table if not exists public.content_concepts (
  id text primary key,
  campaign_id text not null references public.campaigns(id) on delete cascade,
  "order" integer not null,
  title text not null,
  marketing_objective text not null,
  target_audience text not null,
  funnel_stage text not null,
  creative_concept text not null,
  hook text not null,
  key_message text not null,
  format text not null,
  cta text not null,
  hashtags jsonb not null default '[]',
  kpi text not null,
  visual_concept text not null default '',
  product_ids jsonb not null default '[]',
  claims jsonb not null default '[]',
  status text not null default 'draft',
  approved_by text,
  approved_at timestamptz,
  origin text not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists concepts_campaign_idx on public.content_concepts(campaign_id);

create table if not exists public.captions (
  id text primary key,
  concept_id text not null references public.content_concepts(id) on delete cascade,
  campaign_id text not null references public.campaigns(id) on delete cascade,
  version integer not null,
  text text not null,
  hashtags jsonb not null default '[]',
  alt_text text not null default '',
  origin text not null,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  unique (concept_id, version)
);

create table if not exists public.prompts (
  id text primary key,
  campaign_id text not null references public.campaigns(id) on delete cascade,
  stage text not null,
  concept_id text,
  slide_id text,
  template_id text not null,
  template_version text not null,
  system text not null default '',
  "user" text not null,
  provider text not null,
  model text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.generated_images (
  id text primary key,
  campaign_id text not null references public.campaigns(id) on delete cascade,
  concept_id text,
  slide_id text,
  kind text not null,
  provider text not null,
  model text not null default '',
  mode text not null,
  prompt_id text references public.prompts(id) on delete set null,
  storage_path text not null,
  mime_type text not null default 'image/png',
  width integer not null,
  height integer not null,
  seed text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.carousel_slides (
  id text primary key,
  concept_id text not null references public.content_concepts(id) on delete cascade,
  campaign_id text not null references public.campaigns(id) on delete cascade,
  "order" integer not null,
  format text not null check (format in ('feed','square','story')),
  layout text not null,
  kicker text not null default '',
  headline text not null,
  body text not null default '',
  cta_text text not null default '',
  product_asset_id text references public.brand_assets(id) on delete set null,
  background_image_id text references public.generated_images(id) on delete set null,
  style text not null default 'editorial-dark',
  show_demo_badge boolean not null default true,
  version integer not null default 1,
  history jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.quality_checks (
  id text primary key,
  campaign_id text not null references public.campaigns(id) on delete cascade,
  concept_id text,
  slide_id text,
  category text not null,
  label text not null,
  status text not null check (status in ('PASS','FAIL','HUMAN_REVIEW')),
  severity text not null check (severity in ('critical','major','minor')),
  details text not null default '',
  evidence jsonb not null default '[]',
  origin text not null check (origin in ('auto','ai','manual')),
  supersedes text,
  reviewer text,
  run_id text,
  created_at timestamptz not null default now()
);
create index if not exists qc_campaign_idx on public.quality_checks(campaign_id);

create table if not exists public.approvals (
  id text primary key,
  campaign_id text not null references public.campaigns(id) on delete cascade,
  target_type text not null,
  target_id text not null,
  decision text not null,
  reviewer text not null,
  role text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.exports (
  id text primary key,
  campaign_id text not null references public.campaigns(id) on delete cascade,
  kind text not null,
  file_name text not null,
  size_bytes integer not null,
  created_by text not null default '',
  created_at timestamptz not null default now()
);

-- ───────────── Row Level Security ─────────────
alter table public.users enable row level security;
alter table public.brands enable row level security;
alter table public.products enable row level security;
alter table public.brand_assets enable row level security;
alter table public.sources enable row level security;
alter table public.campaigns enable row level security;
alter table public.stage_runs enable row level security;
alter table public.content_concepts enable row level security;
alter table public.captions enable row level security;
alter table public.prompts enable row level security;
alter table public.generated_images enable row level security;
alter table public.carousel_slides enable row level security;
alter table public.quality_checks enable row level security;
alter table public.approvals enable row level security;
alter table public.exports enable row level security;

create policy users_self on public.users for all using (id = auth.uid()::text) with check (id = auth.uid()::text);
create policy brands_owner on public.brands for all using (owner_id = auth.uid()::text) with check (owner_id = auth.uid()::text);
create policy campaigns_owner on public.campaigns for all using (owner_id = auth.uid()::text) with check (owner_id = auth.uid()::text);

create or replace function public.owns_brand(b text) returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from public.brands where id = b and owner_id = auth.uid()::text) $$;
create or replace function public.owns_campaign(c text) returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from public.campaigns where id = c and owner_id = auth.uid()::text) $$;

create policy products_owner on public.products for all using (public.owns_brand(brand_id)) with check (public.owns_brand(brand_id));
create policy assets_owner on public.brand_assets for all using (public.owns_brand(brand_id)) with check (public.owns_brand(brand_id));
create policy sources_owner on public.sources for all using (public.owns_brand(brand_id)) with check (public.owns_brand(brand_id));
create policy runs_owner on public.stage_runs for all using (public.owns_campaign(campaign_id)) with check (public.owns_campaign(campaign_id));
create policy concepts_owner on public.content_concepts for all using (public.owns_campaign(campaign_id)) with check (public.owns_campaign(campaign_id));
create policy captions_owner on public.captions for all using (public.owns_campaign(campaign_id)) with check (public.owns_campaign(campaign_id));
create policy prompts_owner on public.prompts for all using (public.owns_campaign(campaign_id)) with check (public.owns_campaign(campaign_id));
create policy images_owner on public.generated_images for all using (public.owns_campaign(campaign_id)) with check (public.owns_campaign(campaign_id));
create policy slides_owner on public.carousel_slides for all using (public.owns_campaign(campaign_id)) with check (public.owns_campaign(campaign_id));
create policy qc_owner on public.quality_checks for all using (public.owns_campaign(campaign_id)) with check (public.owns_campaign(campaign_id));
create policy approvals_owner on public.approvals for all using (public.owns_campaign(campaign_id)) with check (public.owns_campaign(campaign_id));
create policy exports_owner on public.exports for all using (public.owns_campaign(campaign_id)) with check (public.owns_campaign(campaign_id));

-- ───────────── Storage bucket (private) ─────────────
insert into storage.buckets (id, name, public) values ('brand-assets', 'brand-assets', false)
on conflict (id) do nothing;
-- Object keys are prefixed with the owner's user id: "<uid>/..."
create policy "assets_rw_own_prefix" on storage.objects for all
  using (bucket_id = 'brand-assets' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'brand-assets' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== supabase/migrations/0002_schedule.sql =====
-- content calendar: planned publish time per post
alter table public.content_concepts add column if not exists scheduled_at timestamptz null;

-- ===== supabase/migrations/0003_brand_fit.sql =====
-- strategy explains why each post fits the brand (template 2.2.0)
alter table public.content_concepts add column if not exists brand_fit text not null default '';
