-- Applied Khasra migration 20261102030030; guard village transition behind a valid invocation lease.
CREATE OR REPLACE FUNCTION public.kisaan_parcel_claim_next_village()
 RETURNS TABLE(selected_village_id uuid)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare candidate_id uuid;
begin
 if not exists(
  select 1 from public.parcel_import_control c
  where c.id=true and c.enabled=true and c.auto_advance=true
   and c.phase in ('complete','review')
   and c.lease_token is not null and c.lease_expires_at>now()
 ) then return;end if;
 select q.village_id into candidate_id
 from public.parcel_village_queue q
 join public.villages v on v.id=q.village_id
 where q.status='candidate' and q.next_attempt_at<=now()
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
end $function$;
revoke all on function public.kisaan_parcel_claim_next_village() from public,anon,authenticated;
grant execute on function public.kisaan_parcel_claim_next_village() to service_role;
