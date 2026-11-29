-- strategy explains why each post fits the brand (template 2.2.0)
alter table public.content_concepts add column if not exists brand_fit text not null default '';
