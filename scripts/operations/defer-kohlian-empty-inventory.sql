-- One-time operator handoff, NOT automatic skipping and NOT completion.
-- Kohlian: 3 empty inventory results, no directory data or recorded bounds.
-- Preserve its review record, retries and error. Dalla is the next known data-bearing candidate.
do $handoff$
declare old_id uuid; next_id uuid;
begin
 if not pg_try_advisory_xact_lock(260,20261121) then raise exception 'Handoff busy'; end if;
 select c.village_id into old_id from public.parcel_import_control c
 join public.villages v on v.id=c.village_id
 join public.parcel_village_queue q on q.village_id=v.id
 where c.id=true and not c.enabled and not c.auto_advance and c.phase='review'
 and c.lease_token is null and c.inventory_count is null
 and c.last_error='inventory: Inventory contains zero source features; availability unconfirmed'
 and v.district_code='08' and v.gis_code='0808700200428281'
 and v.source_has_data=false and v.native_bounds is null and v.geographic_bounds is null
 and q.status='review' and q.failure_count=3
 and exists(select 1 from public.bhunaksha_import_nodes n where n.gis_code=v.gis_code and n.depth=5 and n.status='done' and n.source_has_data=false and n.native_bounds is null)
 and not exists(select 1 from public.parcels p where p.village_id=v.id)
 and not exists(select 1 from public.parcel_import_inventory i where i.village_id=v.id)
 and not exists(select 1 from public.village_emergency_backup_audit a where a.village_id=v.id)
 for update of c,q;
 if old_id is null then raise exception 'Kohlian exception prerequisites not met'; end if;
 if (select count(*) from public.district_core_import_plan where is_active)<>1
 or not exists(select 1 from public.district_core_import_plan where district_code='08' and is_active and not advance_enabled)
 then raise exception 'District isolation failed';end if;
 select v.id into next_id from public.villages v join public.parcel_village_queue q on q.village_id=v.id
 where v.gis_code='0808700200428288' and v.district_code='08' and v.source_has_data=true and v.native_bounds is not null
 and q.status='candidate' and q.next_attempt_at<=now()
 and exists(select 1 from public.bhunaksha_import_nodes n where n.gis_code=v.gis_code and n.depth=5 and n.status='done')
 and not exists(select 1 from public.parcels p where p.village_id=v.id)
 and not exists(select 1 from public.parcel_import_inventory i where i.village_id=v.id)
 and exists(select 1 from public.village_core_source_capabilities s where s.village_id=v.id)
 for update of q;
 if next_id is null then raise exception 'Dalla candidate prerequisites not met'; end if;
 update public.parcel_village_queue set status='running',failure_count=0,last_error=null,next_attempt_at=now(),updated_at=now() where village_id=next_id;
 update public.parcel_import_control set village_id=next_id,enabled=true,phase='inventory',inventory_count=null,pilot_max_details=10000,max_requests_per_run=10,auto_advance=false,last_error=null,last_run_at=null,lease_token=null,lease_expires_at=null where id=true;
end $handoff$;
