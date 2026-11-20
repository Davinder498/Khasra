-- Applied in dedicated Khasra Supabase project on 20261120082150.
-- Service-role-only, published-verified one-village pilot; no owner text or WMS dependence.

-- Private, independently drawable emergency cadastral map prototype.
-- The source fields are already stored in parcel geometries; no external
-- BhuNaksha HTTP requests or cached WMS imagery are required.
-- Limited to the published, fully reconciled Nanoharni pilot.
create or replace function public.kisaan_emergency_map(
 p_village_id uuid,
 p_projection text default 'geographic'
)
returns jsonb
language plpgsql stable security invoker
set search_path to '' as $$
declare
  v record;
  r record;
  feature_count int;
  oldest_checked timestamptz;
  newest_checked timestamptz;
  payload jsonb;
begin
  if p_village_id is null or p_projection not in ('geographic','native') then
    raise exception 'Invalid emergency map request' using errcode='22023';
  end if;
  select id,name_raw,gis_code,attribution,use_notice,map_status,published
    into v from public.villages
    where id=p_village_id and gis_code='0808904533628011'
      and published=true and map_status='raster_verified';
  if not found then
    raise exception 'Emergency map not enabled for this village' using errcode='22023';
  end if;
  select inventoried_features,stored_features,valid_geometries,ready_for_source_review
    into r from public.parcel_village_reconciliation
    where village_id=p_village_id;
  if not found or r.ready_for_source_review is distinct from true
    or r.inventoried_features is null
    or r.inventoried_features<=0
    or r.inventoried_features>2000
    or r.stored_features<>r.inventoried_features
    or r.valid_geometries<>r.inventoried_features then
    raise exception 'Emergency map source inventory is not completely reconciled'
      using errcode='22023';
  end if;

  select count(*)::int,min(p.source_checked_at),max(p.source_checked_at)
  into feature_count,oldest_checked,newest_checked
  from public.parcels p where p.village_id=p_village_id and
    p.geographic_geometry is not null and p.native_geometry is not null;
  if feature_count<>r.inventoried_features then
    raise exception 'Emergency map geometry coverage does not match source inventory'
      using errcode='22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'type','Feature',
    'geometry',gis.st_asgeojson(
        case when p_projection='native' then p.native_geometry else p.geographic_geometry end,
        8
      )::jsonb,
    'properties',jsonb_build_object(
      'sourcePlotId',p.source_plot_id,
      'khasra',nullif(btrim(p.plot_no_raw),''),
      'mapAreaRaw',p.area_raw,
      'sourceCheckedAt',p.source_checked_at
    )
   ) order by p.source_plot_id),'[]'::jsonb)
  into payload
  from public.parcels p
  where p.village_id=p_village_id;
  return jsonb_build_object(
    'type','FeatureCollection',
    'features',payload,
    'metadata',jsonb_build_object(
      'villageId',v.id,'villageName',v.name_raw,
      'projection',p_projection,
      'source','Stored Punjab BhuNaksha parcel shapes',
      'featureCount',feature_count,
      'oldestSourceCheck',oldest_checked,
      'latestSourceCheck',newest_checked,
      'originalKaramAnnotationsAvailable',false,
      'ownershipIncluded',false,
      'attribution',coalesce(v.attribution,'Punjab BhuNaksha'),
      'notice','Saved, potentially outdated, provisional cadastral shapes. Not official land records, survey boundaries or original LENGTH_KRM measurements.'
    )
  );
end $$;
revoke all on function public.kisaan_emergency_map(uuid,text) from public,anon,authenticated;
grant execute on function public.kisaan_emergency_map(uuid,text) to service_role;

