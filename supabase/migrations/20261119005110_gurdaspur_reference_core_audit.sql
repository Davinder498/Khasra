-- Applied to Khasra Supabase project vyszgrzpkdjrdmhizqyr; migration version 20261119005110.

-- District-first Gurdaspur reference pilot; does not activate old importer or advance villages.
alter table public.district_core_import_plan
 add column if not exists is_active boolean not null default false;
create unique index if not exists one_active_district_core_import
 on public.district_core_import_plan(is_active) where is_active;
alter table public.parcel_core_data_status
 add column if not exists khasra_label_status text
 check (khasra_label_status in ('present','blank_in_source','unknown'));

create table if not exists public.village_core_source_capabilities (
 village_id uuid primary key references public.villages(id),
 district_code text not null,
 source_layer_status text not null default 'not_checked'
  check(source_layer_status in ('not_checked','layer_listed','structured_verified','raster_only','absent','error')),
 length_krm_layer_code text,
 length_krm_geometry_type text,
 measurement_contract_status text not null default 'unverified'
  check(measurement_contract_status in ('unverified','structured_verified','raster_only','source_absent','error')),
 source_layer_metadata jsonb,
 last_checked_at timestamptz,
 last_error text,
 created_at timestamptz not null default now()
);
alter table public.village_core_source_capabilities enable row level security;
revoke all on public.village_core_source_capabilities from public,anon,authenticated;
create index if not exists village_core_source_capabilities_district_idx
 on public.village_core_source_capabilities(district_code);

insert into public.district_core_import_plan(district_code,district_name_raw,reference_village_id,stage,advance_enabled,is_active)
select district_code,district_name_raw,id,'reference_village',false,true
from public.villages where gis_code='0808904533628011'
on conflict(district_code) do update set
 reference_village_id=excluded.reference_village_id,
 stage='reference_village',advance_enabled=false,is_active=true;

update public.district_core_import_plan set is_active=false where district_code<>'08';

insert into public.village_core_source_capabilities(village_id,district_code)
select id,district_code from public.villages where gis_code='0808904533628011'
on conflict(village_id) do nothing;

insert into public.parcel_core_data_status(
 parcel_id,village_id,identity_status,geometry_status,area_status,area_unit_verified,
 ownership_status,measurement_status,khasra_label_status,source_notes)
select p.id,p.village_id,
 case when p.source_plot_id is not null and p.source_plot_id<>'' then 'acquired' else 'needs_review' end,
 case when p.native_geometry is not null and p.geographic_geometry is not null
  and gis.st_isvalid(p.native_geometry) and gis.st_isvalid(p.geographic_geometry)
  then 'acquired' else 'needs_review' end,
 case when p.area_raw is not null and p.map_area_raw is not null then 'acquired' else 'pending' end,
 false,
 case when coalesce(p.source_data->>'info','') like 'ERROR:%' then 'retrieval_failed'
  when coalesce(p.source_data->>'info','')='' then 'source_empty'
  when exists(select 1 from public.parcel_ownership_entries o where o.parcel_id=p.id) then 'acquired'
  else 'needs_review' end,
 case when exists(select 1 from public.parcel_measurements m where m.parcel_id=p.id) then 'acquired' else 'pending' end,
 case when p.plot_no_raw is null then 'unknown'
  when btrim(p.plot_no_raw)='' then 'blank_in_source' else 'present' end,
 'Original LENGTH_KRM annotations not yet imported as structured numeric source measurements.'
from public.parcels p
where p.village_id=(select id from public.villages where gis_code='0808904533628011')
on conflict(parcel_id) do update set
 identity_status=excluded.identity_status,
 geometry_status=excluded.geometry_status,
 area_status=excluded.area_status,
 ownership_status=excluded.ownership_status,
 measurement_status=excluded.measurement_status,
 khasra_label_status=excluded.khasra_label_status,
 last_audited_at=now();

create view public.village_core_import_audit with (security_invoker=true) as
select v.id as village_id,v.district_code,v.name_raw as village_name,v.gis_code,
 coalesce(q.source_inventory_count,0) as source_inventory_count,
 count(s.parcel_id)::int as audited_features,
 count(*) filter(where s.identity_status='acquired')::int as valid_source_identifiers,
 count(*) filter(where s.khasra_label_status='present')::int as labeled_khasra,
 count(*) filter(where s.khasra_label_status='blank_in_source')::int as blank_khasra,
 count(*) filter(where s.geometry_status='acquired')::int as valid_polygons,
 count(*) filter(where s.area_status='acquired')::int as source_area_present,
 count(*) filter(where s.ownership_status='acquired')::int as owner_data_present,
 count(*) filter(where s.ownership_status='source_empty')::int as owner_source_empty,
 count(*) filter(where s.ownership_status='retrieval_failed')::int as owner_source_errors,
 count(*) filter(where s.measurement_status='acquired')::int as original_measurements_present,
 c.source_layer_status,c.measurement_contract_status,
 (count(s.parcel_id)>0
  and count(s.parcel_id)=coalesce(q.source_inventory_count,-1)
  and count(*) filter(where s.identity_status='acquired' and s.geometry_status='acquired' and s.area_status='acquired')=count(s.parcel_id)
  and count(*) filter(where s.ownership_status in ('pending','needs_review'))=0) as base_parcel_import_reconciled,
 (count(s.parcel_id)>0
  and count(s.parcel_id)=coalesce(q.source_inventory_count,-1)
  and count(*) filter(where s.identity_status='acquired' and s.geometry_status='acquired' and s.area_status='acquired')=count(s.parcel_id)
  and count(*) filter(where s.ownership_status in ('pending','needs_review','retrieval_failed'))=0
  and count(*) filter(where s.measurement_status='pending')=0) as fully_resolved_core
from public.villages v
join public.village_core_source_capabilities c on c.village_id=v.id
left join public.parcel_village_queue q on q.village_id=v.id
left join public.parcel_core_data_status s on s.village_id=v.id
group by v.id,q.source_inventory_count,c.source_layer_status,c.measurement_contract_status;
revoke all on public.village_core_import_audit from public,anon,authenticated;

