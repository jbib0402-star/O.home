revoke all privileges on table public.record_collection from public, anon, authenticated;
grant select on table public.record_collection to anon, authenticated;
grant insert, update, delete on table public.record_collection to authenticated;
