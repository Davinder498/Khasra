-- Applied to Khasra Supabase, version 20261119092750.

-- Strengthen the village-level acceptance gate: source measurements, original
-- khasra labels and independently verified area units cannot silently be omitted.
create or replace view public.village_core_import_audit with (security_invoker=true) as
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
 (count(s.parcel_id)>0 and count(s.parcel_id)=coalesce(q.source_inventory_count,-1)
  and count(*) filter(where s.identity_status='acquired' and s.geometry_status='acquired'
    and s.area_status='acquired')=count(s.parcel_id)
  and count(*) filter(where s.ownership_status in ('pending','needs_review'))=0) as base_parcel_import_reconciled,
 (count(s.parcel_id)>0 and count(s.parcel_id)=coalesce(q.source_inventory_count,-1)
  and coalesce(bool_and(
   s.identity_status='acquired' and s.geometry_status='acquired'
   and s.area_status='acquired' and s.area_unit_verified=true
   and s.khasra_label_status in ('present','blank_in_source')
   and s.ownership_status in ('acquired','source_empty')
   and s.measurement_status in ('acquired','source_empty')
  ),false)) as fully_resolved_core,
 count(*) filter(where s.area_unit_verified)::int as area_units_verified
from public.villages v
join public.village_core_source_capabilities c on c.village_id=v.id
left join public.parcel_village_queue q on q.village_id=v.id
left join public.parcel_core_data_status s on s.village_id=v.id
group by v.id,q.source_inventory_count,c.source_layer_status,c.measurement_contract_status;
revoke all on public.village_core_import_audit from public,anon,authenticated;

