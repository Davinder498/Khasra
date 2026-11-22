-- Applied in dedicated Khasra Supabase (version 20261120060051).
-- Explicitly separate complete source-feature import from original numeric measurement coverage.
-- A BhuNaksha raster LENGTH_KRM layer may be usable for map display while
-- parcel_measurements remains empty; never call it survey-grade dimensions.
create view public.village_core_source_review with (security_invoker=true) as
select v.id village_id,v.district_code,v.name_raw village_name,v.gis_code,
 q.status as queue_status,
 coalesce(q.source_inventory_count,0) as source_feature_count,
 count(s.parcel_id)::integer as audited_parcels,
 count(*) filter(where s.identity_status='acquired')::integer as identity_acquired,
 count(*) filter(where s.khasra_label_status='present')::integer as khasra_label_present,
 count(*) filter(where s.khasra_label_status='blank_in_source')::integer as khasra_label_source_blank,
 count(*) filter(where s.geometry_status='acquired')::integer as valid_polygons,
 count(*) filter(where s.area_status='acquired')::integer as source_area_present,
 count(*) filter(where s.ownership_status='acquired')::integer as owner_retrieved,
 count(*) filter(where s.ownership_status='source_empty')::integer as owner_not_supplied,
 count(*) filter(where s.ownership_status not in ('acquired','source_empty'))::integer as owner_unresolved,
 count(*) filter(where s.measurement_status='acquired')::integer as numeric_source_measurements,
 c.measurement_contract_status as original_measurement_availability,
 c.length_krm_layer_code as original_length_layer,
 (count(s.parcel_id)>0 and count(s.parcel_id)=coalesce(q.source_inventory_count,0)
  and count(*) filter(where s.identity_status='acquired'
    and s.geometry_status='acquired' and s.area_status='acquired')=count(s.parcel_id)
  and count(*) filter(where s.ownership_status not in ('acquired','source_empty'))=0
  and coalesce(q.status,'') in ('review','complete')) as source_inventory_and_owner_reconciled,
 (count(s.parcel_id)>0 and count(s.parcel_id)=coalesce(q.source_inventory_count,0)
  and count(*) filter(where s.identity_status='acquired'
    and s.geometry_status='acquired' and s.area_status='acquired')=count(s.parcel_id)
  and count(*) filter(where s.ownership_status not in ('acquired','source_empty'))=0
  and c.measurement_contract_status in ('raster_only','structured_verified')
  and (c.measurement_contract_status='raster_only' or
    count(*) filter(where s.measurement_status='acquired')=count(s.parcel_id))) as eligible_for_exception_review
from public.villages v
join public.village_core_source_capabilities c on c.village_id=v.id
left join public.parcel_village_queue q on q.village_id=v.id
left join public.parcel_core_data_status s on s.village_id=v.id
group by v.id,q.status,q.source_inventory_count,
 c.measurement_contract_status,c.length_krm_layer_code;
revoke all on public.village_core_source_review from public,anon,authenticated;

update public.parcel_village_queue
set last_error='Source features and owner responses reconciled; original LENGTH_KRM is raster-only, per-parcel numeric lengths unavailable; manual exception review required',
 updated_at=now()
where village_id=(select id from public.villages where gis_code='0808700200428279')
 and status='review' and source_inventory_count=177
 and not exists(select 1 from public.parcel_import_inventory i
   where i.village_id=public.parcel_village_queue.village_id and i.status<>'done');
update public.parcel_import_control
set last_error='Chuharpur source inventory complete; numeric original Karam measurements not available, raster-only overlay verified; village approval pending'
where id=true and enabled=false and auto_advance=false and phase='review'
 and village_id=(select id from public.villages where gis_code='0808700200428279');

