-- Kisaan: BhuNaksha-derived parcel storage; no ingestion and no public access.
-- Existing public.villages and public.village_aliases remain untouched.
create schema if not exists gis;
create extension if not exists postgis with schema gis;

create table public.parcels (
 id uuid primary key default gen_random_uuid(),
 village_id uuid not null references public.villages(id),
 plot_no_raw text not null check (length(trim(plot_no_raw)) between 1 and 128),
 source_plot_id text,
 pniu_raw text,
 geometry_wkt_raw text,
 native_geometry gis.geometry(MultiPolygon,0),
 geographic_geometry gis.geometry(MultiPolygon,4326),
 geographic_status text not null default 'unverified' check (geographic_status in ('unverified','source_transformed','alignment_verified')),
 area_raw text,
 map_area_raw text,
 formatted_area_raw text,
 source_data jsonb not null default '{}'::jsonb check(jsonb_typeof(source_data)='object'),
 source_hash text,
 source_checked_at timestamptz,
 source_changed_at timestamptz,
 record_status text not null default 'active' check(record_status in ('active','source_absent','unverified')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(village_id,plot_no_raw),
 check (native_geometry is null or gis.ST_IsValid(native_geometry)),
 check (geographic_geometry is null or gis.ST_IsValid(geographic_geometry)),
 check (geographic_status = 'unverified' or geographic_geometry is not null)
);
create index parcels_source_plot_idx on public.parcels(village_id,source_plot_id) where source_plot_id is not null;
create index parcels_geographic_gist on public.parcels using gist(geographic_geometry) where geographic_geometry is not null;

create table public.parcel_ownership_entries (
 id uuid primary key default gen_random_uuid(),
 parcel_id uuid not null references public.parcels(id) on delete cascade,
 source_ordinal integer not null check(source_ordinal > 0),
 owner_full_name_raw text not null check(length(trim(owner_full_name_raw)) > 0),
 owner_name_normalized text generated always as (public.registry_normalize(owner_full_name_raw)) stored,
 owner_share_raw text,
 khewat_no_raw text,
 land_type_raw text,
 field_area_raw text,
 source_entry_text text not null,
 share_scope text not null default 'unverified' check(share_scope in ('unverified','parcel','khewat')),
 unique(parcel_id,source_ordinal)
);
create index ownership_owner_search_idx on public.parcel_ownership_entries(owner_name_normalized text_pattern_ops);
create index ownership_parcel_idx on public.parcel_ownership_entries(parcel_id);

create table public.parcel_measurements (
 id uuid primary key default gen_random_uuid(),
 parcel_id uuid not null references public.parcels(id) on delete cascade,
 source_layer_code text not null,
 measurement_kind text not null,
 source_ordinal integer not null default 1 check(source_ordinal > 0),
 value_raw text not null,
 unit_raw text,
 source_payload jsonb not null default '{}'::jsonb check(jsonb_typeof(source_payload)='object'),
 unique(parcel_id,source_layer_code,measurement_kind,source_ordinal)
);

create table public.map_assets (
 id uuid primary key default gen_random_uuid(),
 village_id uuid not null references public.villages(id),
 parcel_id uuid references public.parcels(id) on delete set null,
 layer_code text not null,
 storage_bucket text not null,
 storage_path text not null,
 source_hash text not null,
 captured_at timestamptz not null default now(),
 current_asset boolean not null default false,
 metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(metadata)='object'),
 unique(storage_bucket,storage_path)
);
create unique index map_assets_current_idx on public.map_assets(village_id,layer_code,storage_path) where current_asset;

create table public.source_snapshots (
 id uuid primary key default gen_random_uuid(),
 village_id uuid not null references public.villages(id),
 parcel_id uuid references public.parcels(id) on delete set null,
 source_endpoint text not null,
 response_hash text not null,
 response_payload jsonb not null check(jsonb_typeof(response_payload)='object'),
 observed_at timestamptz not null default now()
);
create index source_snapshots_lookup_idx on public.source_snapshots(parcel_id,observed_at desc);

create table public.parcel_revisions (
 id uuid primary key default gen_random_uuid(),
 parcel_id uuid not null references public.parcels(id) on delete cascade,
 previous_source_hash text,
 previous_record jsonb not null check(jsonb_typeof(previous_record)='object'),
 replaced_at timestamptz not null default now()
);
create index parcel_revisions_history_idx on public.parcel_revisions(parcel_id,replaced_at desc);

create table public.sync_jobs (
 id uuid primary key default gen_random_uuid(),
 village_id uuid references public.villages(id),
 job_kind text not null check(job_kind in ('village_import','parcel_refresh','map_refresh')),
 status text not null default 'queued' check(status in ('queued','running','completed','failed','partial')),
 cursor_state jsonb not null default '{}'::jsonb check(jsonb_typeof(cursor_state)='object'),
 attempts integer not null default 0 check(attempts >= 0),
 started_at timestamptz,
 finished_at timestamptz,
 next_check_at timestamptz,
 error_summary text,
 created_at timestamptz not null default now()
);
create index sync_jobs_work_idx on public.sync_jobs(status,next_check_at,created_at);

-- All new tables are private: no direct API access, and no client writes.
do $$
declare t text;
begin
 foreach t in array array['parcels','parcel_ownership_entries','parcel_measurements','map_assets','source_snapshots','parcel_revisions','sync_jobs']
 loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on table public.%I from public, anon, authenticated',t);
 end loop;
end $$;
