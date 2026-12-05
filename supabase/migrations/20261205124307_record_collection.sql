-- Adds the record archive to an existing O.HOME Supabase installation.
create table if not exists public.record_collection (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  author_id text,
  visibility text not null default 'public',
  editor_ids text[] not null default '{}',
  sort double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.record_collection enable row level security;
create index if not exists record_collection_sort_idx on public.record_collection (sort);
create index if not exists record_collection_author_idx on public.record_collection (author_id);

drop policy if exists "read" on public.record_collection;
create policy "read" on public.record_collection for select to anon, authenticated
using (
  visibility = 'public'
  or (visibility = 'member' and (select auth.uid()) is not null)
  or author_id = (select auth.uid())::text
  or (select auth.uid())::text = any(editor_ids)
  or (select private.is_admin())
);

drop policy if exists "insert" on public.record_collection;
create policy "insert" on public.record_collection for insert to authenticated
with check (author_id = (select auth.uid())::text or (select private.is_admin()));

drop policy if exists "update" on public.record_collection;
create policy "update" on public.record_collection for update to authenticated
using (author_id = (select auth.uid())::text or (select private.is_admin()))
with check (author_id = (select auth.uid())::text or (select private.is_admin()));

drop policy if exists "delete" on public.record_collection;
create policy "delete" on public.record_collection for delete to authenticated
using (author_id = (select auth.uid())::text or (select private.is_admin()));

grant select on public.record_collection to anon, authenticated;
grant insert, update, delete on public.record_collection to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.record_collection;
exception when duplicate_object then null;
end $$;
