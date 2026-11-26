CREATE OR REPLACE FUNCTION public.kisaan_backup_advance_one_gurdaspur_village()
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 c record;
 a record;
 next_id uuid;
 feature_max timestamptz;
 active_count int;
begin
 if not pg_try_advisory_xact_lock(260,20261121) then return 'handoff_busy';end if;
 select * into c from public.parcel_import_control where id=true for update;
 if not found then return 'missing_control'; end if;
 -- In-progress, failed or leased workers must never be moved.
 if c.enabled or c.auto_advance or c.phase<>'review' or c.lease_token is not null then
  return 'worker_not_in_auditable_review';
 end if;
 select count(*)::int into active_count from public.district_core_import_plan where is_active;
 if active_count<>1 or not exists(
  select 1 from public.district_core_import_plan
  where district_code='08' and is_active and not advance_enabled
 ) then return 'district_isolation_not_approved'; end if;
 select aud.*,v.district_code into a
 from public.village_core_import_audit aud
 join public.villages v on v.id=aud.village_id
 join public.parcel_village_queue q on q.village_id=aud.village_id
 join public.parcel_village_reconciliation r on r.village_id=aud.village_id
 where aud.village_id=c.village_id
  and v.district_code='08'
  and q.status='review'
  and aud.source_inventory_count between 1 and 10000
  and aud.source_inventory_count=c.inventory_count
  and aud.base_parcel_import_reconciled=true
  and aud.valid_source_identifiers=aud.source_inventory_count
  and aud.valid_polygons=aud.source_inventory_count
  and aud.source_area_present=aud.source_inventory_count
  and aud.owner_source_errors=0
  and aud.owner_data_present+aud.owner_source_empty=aud.source_inventory_count
  and r.ready_for_source_review=true
  and r.import_failed=0 and r.import_queued=0 and r.import_unresolved=0
  and r.stored_features=aud.source_inventory_count
  and r.inventoried_features=aud.source_inventory_count
 limit 1;
 if not found then
  -- Exhausted village-specific source errors remain quarantined in review.
  -- Never audit a deferred or quarantined village; only the exact empty-inventory case may defer.
  if not exists (
   select 1 from public.parcel_village_queue q
   where q.village_id=c.village_id and q.status='review'
    and (q.failure_count>=3 or exists(
     select 1 from public.parcel_import_inventory i
     where i.village_id=c.village_id and i.status='failed' and i.attempts>=3
    ))
  ) and not exists (
   select 1 from public.village_core_import_audit aud
   join public.parcel_village_queue q on q.village_id=aud.village_id
   join public.villages v on v.id=aud.village_id
   join public.parcel_village_reconciliation r on r.village_id=aud.village_id
   where aud.village_id=c.village_id and v.district_code='08'
    and q.status='review' and aud.owner_source_errors>0
    and aud.source_inventory_count between 1 and 10000
    and aud.source_inventory_count=c.inventory_count
    and aud.base_parcel_import_reconciled
    and aud.valid_source_identifiers=aud.source_inventory_count
    and aud.valid_polygons=aud.source_inventory_count
    and aud.source_area_present=aud.source_inventory_count
    and aud.owner_data_present+aud.owner_source_empty+aud.owner_source_errors=aud.source_inventory_count
    and r.ready_for_source_review and r.import_failed=0 and r.import_queued=0 and r.import_unresolved=0
    and r.stored_features=aud.source_inventory_count and r.inventoried_features=aud.source_inventory_count
    and exists (select 1 from public.bhunaksha_import_nodes n where n.depth=5 and n.status='done' and n.gis_code=v.gis_code)
  ) and not exists (
   select 1 from public.parcel_village_queue q
   join public.villages v on v.id=q.village_id
   where q.village_id=c.village_id and v.district_code='08'
    and q.status='candidate' and q.failure_count between 1 and 2
    and q.last_error='inventory: Inventory contains zero source features; availability unconfirmed'
    and q.source_inventory_count is null and c.inventory_count is null
    and not exists(select 1 from public.parcels p where p.village_id=q.village_id)
    and not exists(select 1 from public.parcel_import_inventory i where i.village_id=q.village_id)
    and not exists(select 1 from public.village_emergency_backup_audit e where e.village_id=q.village_id)
  ) then return 'unresolved_source_or_geometry_gaps'; end if;
  -- Ownership retrieval gaps remain in review, never in the successful backup audit.
 else
 select max(p.source_checked_at) into feature_max
 from public.parcels p where p.village_id=c.village_id;
 insert into public.village_emergency_backup_audit (
  village_id,district_code,source_feature_count,owner_entry_parcels,
  owner_source_empty,original_karam_independent,last_source_check,backup_status,assessed_at
 ) values(c.village_id,'08',a.source_inventory_count,a.owner_data_present,
  a.owner_source_empty,false,feature_max,'parcel_shapes_areas_and_available_owners_saved',now())
 on conflict (village_id) do update set
  source_feature_count=excluded.source_feature_count,
  owner_entry_parcels=excluded.owner_entry_parcels,
  owner_source_empty=excluded.owner_source_empty,
  original_karam_independent=false,last_source_check=excluded.last_source_check,
  backup_status=excluded.backup_status,assessed_at=excluded.assessed_at;
 end if;
 -- Do not permit another running village to coexist.
 if exists(select 1 from public.parcel_village_queue where status='running')
 then return 'another_village_running';end if;
 -- Candidate village must have a verified depth-5 GIS code and no imported
 -- features. Do not skip any unresolved review of the CURRENT village.
 select q.village_id into next_id
 from public.parcel_village_queue q
 join public.villages v on v.id=q.village_id
 where v.district_code='08' and q.status='candidate' and q.next_attempt_at<=now()
  and (q.failure_count=0 or (q.failure_count between 1 and 2 and q.last_error='inventory: Inventory contains zero source features; availability unconfirmed'))
  and v.gis_code ~ '^[0-9]{15,17}$'
  and exists(select 1 from public.bhunaksha_import_nodes n
    where n.depth=5 and n.status='done' and n.gis_code=v.gis_code)
  and not exists(select 1 from public.parcels p where p.village_id=q.village_id)
  and not exists(select 1 from public.parcel_import_inventory i where i.village_id=q.village_id)
 order by (q.failure_count>0) desc,case when q.failure_count>0 then q.next_attempt_at end nulls last,v.gis_code,q.created_at
 for update of q skip locked limit 1;
 if next_id is null then return 'no_source_resolved_candidate_in_gurdaspur'; end if;
 update public.parcel_village_queue
 set status='running',updated_at=now(),last_checked_at=now()
 where village_id=next_id and status='candidate';
 if not found then raise exception 'Cannot claim backup candidate';end if;
 update public.parcel_import_control
 set village_id=next_id,enabled=true,phase='inventory',
   inventory_count=null,pilot_max_details=10000,max_requests_per_run=15,
   auto_advance=false,last_error=null,last_run_at=null,
   lease_token=null,lease_expires_at=null
 where id=true and enabled=false and phase='review' and auto_advance=false;
 if not found then raise exception 'Backup control changed during handoff';end if;
 return 'gurdaspur_candidate_claimed';
end $function$
;

create or replace function public.kisaan_defer_empty_inventory(p_village_id uuid,p_token text)
returns integer language plpgsql security invoker set search_path='' as $$
declare c public.parcel_import_control%rowtype; q public.parcel_village_queue%rowtype;
 reason constant text:='inventory: Inventory contains zero source features; availability unconfirmed';
 attempts integer; active_count integer;
begin
 select * into c from public.parcel_import_control where id=true for update;
 if not found or not c.enabled or c.auto_advance or c.phase<>'inventory'
  or c.village_id is distinct from p_village_id or c.inventory_count is not null
  or c.lease_token is distinct from p_token or p_token is null
  or c.lease_expires_at is null or c.lease_expires_at<=clock_timestamp() then return null; end if;
 select count(*) into active_count from public.district_core_import_plan where is_active;
 if active_count<>1 or not exists(select 1 from public.district_core_import_plan where district_code='08' and is_active and not advance_enabled)
  or not exists(select 1 from public.villages v join public.bhunaksha_import_nodes n on n.gis_code=v.gis_code and n.depth=5 and n.status='done' where v.id=p_village_id and v.district_code='08') then return null; end if;
 select * into q from public.parcel_village_queue where village_id=p_village_id for update;
 if not found or q.status<>'running' or q.failure_count not between 0 and 1
  or q.source_inventory_count is not null or q.next_attempt_at>now()
  or (q.failure_count>0 and q.last_error is distinct from reason)
  or exists(select 1 from public.parcel_village_queue x where x.status='running' and x.village_id<>p_village_id)
  or exists(select 1 from public.parcels p where p.village_id=p_village_id)
  or exists(select 1 from public.parcel_import_inventory i where i.village_id=p_village_id)
  or exists(select 1 from public.village_emergency_backup_audit e where e.village_id=p_village_id) then return null; end if;
 if (select count(*) from public.parcel_village_queue x join public.villages v on v.id=x.village_id where v.district_code='08' and x.status='candidate' and x.failure_count>0)>=3 then return null; end if;
 attempts:=q.failure_count+1;
 update public.parcel_village_queue set status='candidate',failure_count=attempts,last_error=reason,
  next_attempt_at=now()+make_interval(mins=>case when attempts=1 then 10 else 20 end),updated_at=now(),last_checked_at=now()
 where village_id=p_village_id;
 update public.parcel_import_control set enabled=false,phase='review',last_error=reason,last_run_at=now() where id=true;
 return attempts;
end $$;
revoke all on function public.kisaan_defer_empty_inventory(uuid,text) from public,anon,authenticated;
grant execute on function public.kisaan_defer_empty_inventory(uuid,text) to service_role;
