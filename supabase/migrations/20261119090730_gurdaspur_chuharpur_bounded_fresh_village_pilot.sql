-- Applied in Khasra production Supabase (version 20261119090730).

-- Initial bounded fresh-village pilot: first source-eligible Gurdaspur candidate (Chuharpur).
-- Preserve paused Jalandhar inventory; no statewide auto-advance or scheduled dispatch.
do $$
declare target_village uuid := '7c395cd9-be96-4fd8-8c61-90e2cc5d6051';
 old_village uuid;
begin
 perform 1 from public.parcel_import_control where id=true and enabled=false and lease_token is null for update;
 if not found then raise exception 'Unsafe to switch an active or leased parcel worker';end if;
 if not exists(select 1 from public.district_core_import_plan d
   where d.district_code='08' and d.is_active and not d.advance_enabled)
 then raise exception 'Gurdaspur reference district is not exclusively active';end if;
 if (select count(*) from public.district_core_import_plan where is_active)<>1
 then raise exception 'Ambiguous active district';end if;
 if not exists(select 1 from public.villages v join public.parcel_village_queue q on q.village_id=v.id
  where v.id=target_village and v.district_code='08' and q.status='candidate'
   and exists(select 1 from public.bhunaksha_import_nodes n where n.depth=5 and n.status='done' and n.gis_code=v.gis_code))
 then raise exception 'Target is not eligible as a fresh Gurdaspur village';end if;
 select village_id into old_village from public.parcel_import_control where id=true;
 update public.parcel_village_queue
 set status='review',last_error='Paused Jalandhar in-progress inventory preserved for future district backfill',
  updated_at=now(),last_checked_at=now()
 where village_id=old_village and status='running';
 update public.parcel_village_queue
 set status='running',failure_count=0,last_error=null,next_attempt_at=now(),updated_at=now()
 where village_id=target_village and status='candidate';
 update public.parcel_import_control
 set village_id=target_village,enabled=false,auto_advance=false,phase='inventory',
  max_requests_per_run=10,pilot_max_details=10,inventory_count=null,last_error=null,
  lease_token=null,lease_expires_at=null
 where id=true;
 insert into public.village_core_source_capabilities(village_id,district_code)
 values(target_village,'08') on conflict(village_id) do nothing;
end $$;

