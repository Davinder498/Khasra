-- Private, read-only Gurdaspur backup audit. The query returns a single
-- consistent snapshot of counts and village identifiers, never parcel or owner records.
with coverage as materialized (
  select
    v.id, v.gis_code, coalesce(d.name_display, v.name_raw) as village,
    q.status as queue_status, q.failure_count,
    coalesce(r.inventoried_features, 0) as source_parcels,
    coalesce(r.stored_features, 0) as stored_parcels,
    coalesce(r.valid_geometries, 0) as valid_polygons,
    coalesce(r.blank_khasra_features, 0) as source_blank_khasra,
    coalesce(r.plot_identity_mismatches, 0) as plot_identity_mismatches,
    coalesce(r.import_queued, 0) as queued_parcels,
    coalesce(r.import_failed, 0) as failed_parcels,
    coalesce(r.import_unresolved, 0) as unresolved_parcels,
    coalesce(a.source_area_present, 0) as source_area,
    coalesce(a.area_units_verified, 0) as area_units_verified,
    coalesce(a.owner_data_present, 0) as ownership_available,
    coalesce(a.owner_source_empty, 0) as ownership_empty_in_source,
    coalesce(a.owner_source_errors, 0) as ownership_retrieval_errors,
    coalesce(a.original_measurements_present, 0) as original_numeric_measurements,
    a.source_layer_status,
    e.village_id is not null as saved_checkpoint,
    coalesce(e.original_karam_independent, false) as original_karam_independently_saved,
    e.last_source_check as checkpoint_source_checked_at,
    coalesce(
      r.ready_for_source_review and a.base_parcel_import_reconciled
      and a.owner_source_errors = 0
      and a.owner_data_present + a.owner_source_empty = r.inventoried_features,
      false
    ) as base_parcels_reconciled,
    coalesce(a.fully_resolved_core, false) as core_fully_resolved,
    q.last_error = 'inventory: Inventory contains zero source features; availability unconfirmed'
      as empty_inventory_unconfirmed
  from public.villages v
  left join public.village_directory d on d.id = v.id
  left join public.parcel_village_queue q on q.village_id = v.id
  left join public.parcel_village_reconciliation r on r.village_id = v.id
  left join public.village_core_import_audit a on a.village_id = v.id
  left join public.village_emergency_backup_audit e on e.village_id = v.id
  where v.district_code = '08'
),
summary as (
  select
    (select count(*) from public.village_directory where district_code = '08') as directory_villages,
    count(*) as registry_villages,
    count(*) filter (where queue_status = 'candidate') as queued_villages,
    count(*) filter (where queue_status = 'running') as running_villages,
    count(*) filter (where queue_status = 'review') as review_villages,
    count(*) filter (where queue_status = 'complete') as queue_complete_villages,
    count(*) filter (where queue_status is null) as unqueued_villages,
    count(*) filter (where base_parcels_reconciled) as base_reconciled_villages,
    count(*) filter (where core_fully_resolved) as core_resolved_villages,
    count(*) filter (where saved_checkpoint) as checkpoint_villages,
    count(*) filter (where original_karam_independently_saved) as independent_karam_villages,
    count(*) filter (where empty_inventory_unconfirmed) as unconfirmed_empty_inventory_villages,
    coalesce(sum(stored_parcels), 0) as stored_parcels,
    coalesce(sum(stored_parcels) filter (where base_parcels_reconciled), 0) as reconciled_parcels,
    coalesce(sum(original_numeric_measurements), 0) as original_numeric_measurements,
    (select count(*) from public.map_assets m join coverage c on c.id = m.village_id)
      as registered_map_asset_rows
  from coverage
),
touched_villages as (
  select
    c.gis_code, c.village, c.queue_status, c.failure_count,
    c.source_parcels, c.stored_parcels, c.valid_polygons, c.source_blank_khasra,
    c.plot_identity_mismatches, c.queued_parcels, c.failed_parcels, c.unresolved_parcels,
    c.source_area, c.area_units_verified,
    c.ownership_available, c.ownership_empty_in_source, c.ownership_retrieval_errors,
    c.original_numeric_measurements, c.source_layer_status,
    c.base_parcels_reconciled, c.core_fully_resolved, c.saved_checkpoint,
    c.original_karam_independently_saved, c.checkpoint_source_checked_at,
    case
      when c.empty_inventory_unconfirmed then 'source_availability_unconfirmed'
      when c.queue_status = 'running' then 'import_in_progress'
      when c.base_parcels_reconciled and not c.core_fully_resolved then 'base_reconciled_core_gaps'
      when c.queue_status = 'review' and not c.base_parcels_reconciled then 'needs_parcel_review'
    end as follow_up
  from coverage c
  where c.queue_status is distinct from 'candidate' or c.stored_parcels > 0 or c.saved_checkpoint
),
worker as (
  select
    c.gis_code, c.village, p.enabled, p.phase, p.inventory_count,
    p.max_requests_per_run, p.last_run_at, c.stored_parcels, c.queued_parcels, c.failed_parcels
  from public.parcel_import_control p
  join coverage c on c.id = p.village_id
  where p.id = true
)
select jsonb_build_object(
  'captured_at', statement_timestamp(),
  'gurdaspur', (select to_jsonb(s) from summary s),
  'worker', (select to_jsonb(w) from worker w),
  'touched_villages', (
    select coalesce(jsonb_agg(to_jsonb(v) order by v.gis_code), '[]'::jsonb)
    from touched_villages v
  )
) as coverage;
