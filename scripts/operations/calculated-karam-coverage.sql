-- Private read-only measurement coverage for base-audited Gurdaspur villages.
-- Computed measurements are not original LENGTH_KRM source records.
-- No owner data, coordinates, parcel identifiers or source payloads leave the query.
with audited as materialized (
  select a.village_id, a.source_feature_count
  from public.village_emergency_backup_audit a
  join public.villages v on v.id=a.village_id
  where a.district_code='08' and v.district_code='08'
    and a.backup_status='parcel_shapes_areas_and_available_owners_saved'
), eligible as materialized (
  select p.id, p.village_id, p.native_geometry
  from public.parcels p join audited a on a.village_id=p.village_id
  where p.native_geometry is not null
    and not gis.st_isempty(p.native_geometry)
    and gis.st_isvalid(p.native_geometry)
), edges as (
  select p.id, gis.st_length(s.geom)/1.6764 as calculated_karam
  from eligible p cross join lateral gis.st_dumpsegments(p.native_geometry) s
  where gis.st_length(s.geom)>0
)
select statement_timestamp() as checked_at,
  (select count(*) from audited) as base_audited_villages,
  (select coalesce(sum(source_feature_count),0) from audited) as audited_source_parcels,
  (select count(*) from eligible) as valid_native_geometry_parcels,
  count(distinct id) as parcels_with_calculable_segments,
  count(*) as calculated_segments,
  count(*) filter (where abs(calculated_karam-round(calculated_karam))<=0.01) as segments_near_integer,
  'native-coordinate units assumed metres; standard 1.6764 metres/Karam; not original markings or survey accuracy' as qualification
from edges;
