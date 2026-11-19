-- Applied to Khasra Supabase project vyszgrzpkdjrdmhizqyr; migration version 20261119005730.

-- Bounded, isolated ownership-source recheck for the first Gurdaspur village.
-- No scheduled worker; up to 10 selected parcel IDs per manual batch, with retry state.
create table public.parcel_core_ownership_recheck (
 parcel_id uuid primary key references public.parcels(id) on delete cascade,
 village_id uuid not null references public.villages(id),
 status text not null default 'pending'
  check(status in ('pending','retrieved','source_empty','source_error','blocked')),
 attempts integer not null default 0 check(attempts between 0 and 10),
 next_attempt_at timestamptz not null default now(),
 last_attempt_at timestamptz,
 last_error text,
 created_at timestamptz not null default now()
);
create index parcel_core_ownership_recheck_batch_idx on public.parcel_core_ownership_recheck(village_id,status,next_attempt_at);
alter table public.parcel_core_ownership_recheck enable row level security;
revoke all on public.parcel_core_ownership_recheck from public,anon,authenticated;
insert into public.parcel_core_ownership_recheck(parcel_id,village_id)
select id,village_id from public.parcels
where village_id=(select id from public.villages where gis_code='0808904533628011')
 and coalesce(source_data->>'info','') like 'ERROR:%'
on conflict(parcel_id) do nothing;

