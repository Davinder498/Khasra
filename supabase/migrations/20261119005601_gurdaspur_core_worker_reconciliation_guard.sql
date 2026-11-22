-- Applied to Khasra Supabase project vyszgrzpkdjrdmhizqyr; migration version 20261119005601.
-- Scope future parcel writes to the active district, classify core categories, and guard village claim.
-- No source job is resumed by this migration.
create or replace function public.kisaan_parcel_sync_core_status()
returns trigger language plpgsql
set search_path = '' as $$
declare source_info text;
begin
 if not exists (
  select 1 from public.villages v
  join public.district_core_import_plan d on d.district_code=v.district_code
  where v.id=new.village_id and d.is_active=true
 ) then return new;end if;
 source_info := coalesce(new.source_data->>'info','');
 insert into public.parcel_core_data_status (
  parcel_id,village_id,identity_status,geometry_status,area_status,area_unit_verified,
  ownership_status,measurement_status,khasra_label_status,source_notes,last_audited_at
 )
 values (
  new.id,new.village_id,
  case when nullif(btrim(new.source_plot_id),'') is not null then 'acquired' else 'needs_review' end,
  case when new.native_geometry is not null and new.geographic_geometry is not null
    and gis.st_isvalid(new.native_geometry) and gis.st_isvalid(new.geographic_geometry)
    then 'acquired' else 'needs_review' end,
  case when new.area_raw is not null and new.map_area_raw is not null then 'acquired' else 'pending' end,
  false,
  case when source_info like 'ERROR:%' then 'retrieval_failed'
   when source_info='' then 'source_empty'
   when exists(select 1 from public.parcel_ownership_entries o where o.parcel_id=new.id)
     then 'acquired' else 'needs_review' end,
  case when exists(select 1 from public.parcel_measurements m where m.parcel_id=new.id) then 'acquired' else 'pending' end,
  case when new.plot_no_raw is null then 'unknown'
   when btrim(new.plot_no_raw)='' then 'blank_in_source' else 'present' end,
  'Source area and LENGTH_KRM require unit/measurement source-contract validation.',
  now()
 )
 on conflict (parcel_id) do update
 set identity_status=excluded.identity_status,
  geometry_status=excluded.geometry_status,
  area_status=excluded.area_status,
  ownership_status=excluded.ownership_status,
  khasra_label_status=excluded.khasra_label_status,
  last_audited_at=excluded.last_audited_at,
  source_notes=excluded.source_notes;
 return new;
end $$;
revoke all on function public.kisaan_parcel_sync_core_status() from public,anon,authenticated;
grant execute on function public.kisaan_parcel_sync_core_status() to service_role;
drop trigger if exists kisaan_parcel_sync_core_status_trg on public.parcels;
create trigger kisaan_parcel_sync_core_status_trg
 after insert or update of source_data,geometry_wkt_raw,area_raw,map_area_raw,plot_no_raw
 on public.parcels for each row execute function public.kisaan_parcel_sync_core_status();

-- Strictly claim ONLY candidate villages in the active AND explicitly approved district.
-- Existing holder of phase='details' continues its single village without auto advancing.
create or replace function public.kisaan_parcel_claim_next_village()
 returns table(selected_village_id uuid)
 language plpgsql
 set search_path to '' as $$
declare candidate_id uuid;
begin
 if not exists (
  select 1 from public.parcel_import_control c
  where c.id=true and c.enabled=true and c.auto_advance=true
   and c.phase in ('complete','review')
   and c.lease_token is not null and c.lease_expires_at>now()
 ) then return;end if;
 select q.village_id into candidate_id
 from public.parcel_village_queue q
 join public.villages v on v.id=q.village_id
 join public.district_core_import_plan d on d.district_code=v.district_code
 where q.status='candidate' and q.next_attempt_at<=now()
  and d.is_active=true and d.advance_enabled=true
  and length(btrim(v.gis_code))>0
  and exists(select 1 from public.bhunaksha_import_nodes n
   where n.depth=5 and n.status='done' and n.gis_code=v.gis_code)
 order by v.gis_code,q.created_at
 for update of q skip locked limit 1;
 if candidate_id is null then return;end if;
 update public.parcel_village_queue
 set status='running',last_checked_at=now(),last_error=null,updated_at=now()
 where village_id=candidate_id;
 update public.parcel_import_control c
 set village_id=candidate_id,phase='inventory',inventory_count=null,last_error=null,last_run_at=now()
 where c.id=true and c.enabled=true and c.auto_advance=true
  and c.phase in ('complete','review')
  and c.lease_token is not null and c.lease_expires_at>now();
 if not found then raise exception 'Parcel importer cannot claim village without valid run lease';end if;
 return query select candidate_id;
end $$;
revoke all on function public.kisaan_parcel_claim_next_village() from public,anon,authenticated;
grant execute on function public.kisaan_parcel_claim_next_village() to service_role;

