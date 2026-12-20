-- Optional personal feature: saved village shortcuts. This does not gate or
-- change the public live map and parcel endpoints.
create table public.user_saved_villages (
  user_id uuid not null references auth.users(id) on delete cascade,
  village_id uuid not null references public.village_directory(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, village_id)
);

create index user_saved_villages_recent_idx
  on public.user_saved_villages (user_id, created_at desc);

alter table public.user_saved_villages enable row level security;
revoke all on public.user_saved_villages from public, anon, authenticated;
grant select, insert, delete on public.user_saved_villages to authenticated;

create policy saved_villages_select_own
  on public.user_saved_villages for select to authenticated
  using ((select auth.uid()) = user_id);

create policy saved_villages_insert_own
  on public.user_saved_villages for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy saved_villages_delete_own
  on public.user_saved_villages for delete to authenticated
  using ((select auth.uid()) = user_id);
