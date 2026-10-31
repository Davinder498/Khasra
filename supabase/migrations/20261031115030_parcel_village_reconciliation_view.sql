create view public.parcel_village_reconciliation with (security_invoker=true) as
select v.id as village_id,v.name_raw as village_name,v.gis_code,
 coalesce(i.total,0) as inventoried_features,coalesce(i.done,0) as import_done,
 coalesce(i.queued,0) as import_queued,coalesce(i.failed,0) as import_failed,coalesce(i.unresolved,0) as import_unresolved,
 coalesce(s.stored,0) as stored_features,coalesce(s.geom_ok,0) as valid_geometries,coalesce(s.no_plot,0) as blank_khasra_features,
 coalesce(s.identity_mismatch,0) as plot_identity_mismatches,
 (select count(*)::integer from public.parcel_ownership_entries o join public.parcels p on p.id=o.parcel_id where p.village_id=v.id) as owner_entries,
 (coalesce(i.total,0)>0 and i.total=i.done and i.failed=0 and i.unresolved=0 and i.queued=0
 and i.done=s.stored and s.stored=s.geom_ok and s.identity_mismatch=0) as ready_for_source_review
from public.villages v
left join lateral (select count(*)::integer total,count(*) filter(where status='done')::integer done,
 count(*) filter(where status='queued')::integer queued,count(*) filter(where status='failed')::integer failed,
 count(*) filter(where status='unresolved')::integer unresolved
 from public.parcel_import_inventory pi where pi.village_id=v.id) i on true
left join lateral (select count(*)::integer stored,
 count(*) filter(where native_geometry is not null and geographic_geometry is not null
   and gis.st_isvalid(native_geometry) and gis.st_isvalid(geographic_geometry))::integer geom_ok,
 count(*) filter(where plot_no_raw='')::integer no_plot,
 count(*) filter(where not exists(select 1 from public.parcel_import_inventory ii
     where ii.village_id=p.village_id and ii.source_plot_id=p.source_plot_id
       and ii.plot_no_raw=p.plot_no_raw and ii.status='done'))::integer identity_mismatch
 from public.parcels p where p.village_id=v.id) s on true;
revoke all on public.parcel_village_reconciliation from public,anon,authenticated;