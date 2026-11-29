-- content calendar: planned publish time per post
alter table public.content_concepts add column if not exists scheduled_at timestamptz null;
