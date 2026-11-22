-- Reconstructs already-applied Supabase migration 20261119002646.
-- Target: Jalandhar (01) and the Muzaffar Pur reference village. No job is enabled.
create table public.district_core_import_plan (
 district_code text primary key,
 district_name_raw text not null,
 reference_village_id uuid not null references public.villages(id),
 stage text not null default 'reference_village'
  check(stage in ('reference_village','core_import','core_audit','blocked','accepted')),
 advance_enabled boolean not null default false,
 official_village_count integer check(official_village_count is null or official_village_count>=0),
 official_source_label text,
 last_review_at timestamptz,
 created_at timestamptz not null default now()
);
alter table public.district_core_import_plan enable row level security;
revoke all on public.district_core_import_plan from public,anon,authenticated;
create table public.parcel_core_data_status (
 parcel_id uuid primary key references public.parcels(id) on delete cascade,
 village_id uuid not null references public.villages(id),
 identity_status text not null check(identity_status in ('acquired','pending','needs_review')),
 geometry_status text not null check(geometry_status in ('acquired','pending','needs_review','retrieval_failed')),
 area_status text not null check(area_status in ('acquired','pending','needs_review','retrieval_failed')),
 area_unit_verified boolean not null default false,
 ownership_status text not null check(ownership_status in ('acquired','pending','source_empty','retrieval_failed','needs_review')),
 measurement_status text not null check(measurement_status in ('acquired','pending','source_empty','retrieval_failed','needs_review')),
 last_audited_at timestamptz not null default now(),
 source_notes text
);
create index parcel_core_data_status_village_idx
 on public.parcel_core_data_status(village_id,ownership_status,measurement_status);
alter table public.parcel_core_data_status enable row level security;
revoke all on public.parcel_core_data_status from public,anon,authenticated;
insert into public.district_core_import_plan(district_code,district_name_raw,reference_village_id)
select district_code,district_name_raw,id from public.villages
 where gis_code='0100101009030352'
on conflict(district_code) do nothing;
insert into public.parcel_core_data_status (
 parcel_id,village_id,identity_status,geometry_status,area_status,ownership_status,measurement_status,source_notes)
select p.id,p.village_id,
 case when btrim(p.plot_no_raw)<>'' then 'acquired' else 'needs_review' end,
 case when p.native_geometry is not null and p.geographic_geometry is not null
  and gis.st_isvalid(p.native_geometry) and gis.st_isvalid(p.geographic_geometry) then 'acquired' else 'needs_review' end,
 case when p.area_raw is not null and p.map_area_raw is not null then 'acquired' else 'pending' end,
 case when coalesce(p.source_data->>'info','') like 'ERROR:%' then 'retrieval_failed'
  when coalesce(p.source_data->>'info','')='' then 'source_empty'
  when exists(select 1 from public.parcel_ownership_entries o where o.parcel_id=p.id) then 'acquired'
  else 'needs_review' end,
 case when exists(select 1 from public.parcel_measurements m where m.parcel_id=p.id) then 'acquired' else 'pending' end,
 'Source area units and original LENGTH_KRM measurement acquisition are not independently validated.'
 from public.parcels p where p.village_id=(select id from public.villages where gis_code='0100101009030352')
 on conflict(parcel_id) do nothing;
create view public.district_core_import_audit with (security_invoker=true) as
 SELECT d.district_code,
    d.district_name_raw,
    d.stage,
    d.advance_enabled,
    v.gis_code AS reference_gis_code,
    count(s.parcel_id)::integer AS reference_features_audited,
    count(*) FILTER (WHERE s.identity_status = 'acquired'::text)::integer AS identities_acquired,
    count(*) FILTER (WHERE s.geometry_status = 'acquired'::text)::integer AS geometries_acquired,
    count(*) FILTER (WHERE s.area_status = 'acquired'::text)::integer AS source_areas_acquired,
    count(*) FILTER (WHERE s.area_unit_verified)::integer AS area_units_verified,
    count(*) FILTER (WHERE s.ownership_status = 'acquired'::text)::integer AS ownership_acquired,
    count(*) FILTER (WHERE s.ownership_status = 'source_empty'::text)::integer AS ownership_source_empty,
    count(*) FILTER (WHERE s.ownership_status = 'retrieval_failed'::text)::integer AS ownership_failed,
    count(*) FILTER (WHERE s.measurement_status = 'acquired'::text)::integer AS measurements_acquired,
    count(*) FILTER (WHERE s.measurement_status = 'pending'::text)::integer AS measurements_pending,
    count(s.parcel_id) > 0 AND bool_and(s.identity_status = 'acquired'::text AND s.geometry_status = 'acquired'::text AND s.area_status = 'acquired'::text AND s.area_unit_verified AND s.ownership_status = 'acquired'::text AND s.measurement_status = 'acquired'::text) AS reference_core_ready
   FROM district_core_import_plan d
     JOIN villages v ON v.id = d.reference_village_id
     LEFT JOIN parcel_core_data_status s ON s.village_id = v.id
  GROUP BY d.district_code, d.district_name_raw, d.stage, d.advance_enabled, v.gis_code;;
revoke all on public.district_core_import_audit from public,anon,authenticated;
