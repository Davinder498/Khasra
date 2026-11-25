-- Private operator-only report. Never expose this report or source records to clients.
-- Counts source coverage; neither source completeness nor survey/legal validity is inferred.
select v.district_code,
 count(*) as directory_villages,
 count(*) filter(where q.status='complete') as base_queue_complete,
 count(*) filter(where q.status='review') as needs_review,
 count(*) filter(where q.status='running') as running,
 count(*) filter(where q.status='candidate') as pending,
 count(*) filter(where a.village_id is not null) as audited_emergency_villages,
 count(*) filter(where a.original_karam_independent) as audited_original_karam_villages
from public.villages v
left join public.parcel_village_queue q on q.village_id=v.id
left join public.village_emergency_backup_audit a on a.village_id=v.id
group by v.district_code order by v.district_code;

select count(*) as stored_parcels,
 count(*) filter(where p.source_data->>'giscode'=v.gis_code) as source_gis_matches,
 count(*) filter(where nullif(p.plot_no_raw,'') is not null) as khasra_labels,
 count(*) filter(where p.native_geometry is not null and p.geographic_geometry is not null) as both_geometries,
 count(*) filter(where p.area_raw is not null) as source_area,
 count(*) filter(where p.map_area_raw is not null) as source_map_area,
 count(*) filter(where p.formatted_area_raw is not null) as source_formatted_area,
 count(*) filter(where p.source_data ? 'info') as owner_payload_present_not_necessarily_nonempty,
 count(*) filter(where p.source_checked_at is not null) as timestamped
from public.parcels p join public.villages v on v.id=p.village_id;

select (select count(*) from public.parcel_ownership_entries) as owner_entries,
 (select count(*) from public.parcel_measurements) as numeric_measurement_rows,
 (select count(*) from public.map_assets) as registered_map_assets;

select v.district_code,v.gis_code,c.enabled,c.phase,c.inventory_count,c.last_run_at,
 c.last_error,q.failure_count,q.next_attempt_at
from public.parcel_import_control c join public.villages v on v.id=c.village_id
join public.parcel_village_queue q on q.village_id=v.id;
