-- Live Khasra migration version 20261102025514: allow continuing only through completed village directory records.
alter table public.parcel_import_control add column auto_advance boolean not null default false;
alter table public.parcel_import_control add column lease_token text;
alter table public.parcel_import_control add column lease_expires_at timestamptz;
alter table public.parcel_import_control drop constraint parcel_import_control_pilot_max_details_check;
alter table public.parcel_import_control add constraint parcel_import_control_pilot_max_details_check check(pilot_max_details between 1 and 100000);
alter table public.parcel_village_queue add column failure_count integer not null default 0 check(failure_count>=0);
alter table public.parcel_village_queue add column next_attempt_at timestamptz not null default now();
alter table public.parcel_village_queue add column completed_at timestamptz;
create index parcel_village_queue_next_idx on public.parcel_village_queue(status,next_attempt_at,created_at);
CREATE OR REPLACE FUNCTION public.kisaan_parcel_acquire_run(p_token text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare acquired boolean := false;
begin
 if p_token is null or length(p_token)<20 then raise exception 'Invalid lease token'; end if;
 update public.parcel_import_control c
 set lease_token=p_token,lease_expires_at=now()+interval '3 minutes'
 where c.id=true and c.enabled=true
   and (c.lease_expires_at is null or c.lease_expires_at<now())
 returning true into acquired;
 return coalesce(acquired,false);
end $function$;

CREATE OR REPLACE FUNCTION public.kisaan_parcel_claim_next_village()
 RETURNS TABLE(selected_village_id uuid)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare candidate_id uuid;
begin
 if not exists(select 1 from public.parcel_import_control where id=true and enabled=true and auto_advance=true)
 then return;end if;
 select q.village_id into candidate_id
 from public.parcel_village_queue q
 join public.villages v on v.id=q.village_id
 where q.status='candidate' and q.next_attempt_at<=now()
  and length(btrim(v.gis_code))>0
  and exists (
   select 1 from public.bhunaksha_import_nodes n
   where n.depth=5 and n.status='done' and n.gis_code=v.gis_code
  )
 order by v.gis_code,q.created_at
 for update of q skip locked limit 1;
 if candidate_id is null then return;end if;
 update public.parcel_village_queue
 set status='running',last_checked_at=now(),last_error=null,updated_at=now()
 where village_id=candidate_id;
 update public.parcel_import_control
 set village_id=candidate_id,phase='inventory',inventory_count=null,last_error=null,last_run_at=now()
 where id=true and enabled=true and auto_advance=true;
 if not found then raise exception 'Parcel importer disabled while claiming';end if;
 return query select candidate_id;
end $function$;

CREATE OR REPLACE FUNCTION public.kisaan_parcel_release_run(p_token text)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 update public.parcel_import_control set lease_token=null,lease_expires_at=null
 where id=true and lease_token=p_token;
$function$;
revoke all on function public.kisaan_parcel_acquire_run(text),
 public.kisaan_parcel_release_run(text),public.kisaan_parcel_claim_next_village()
 from public,anon,authenticated;
grant execute on function public.kisaan_parcel_acquire_run(text),
 public.kisaan_parcel_release_run(text),public.kisaan_parcel_claim_next_village()
 to service_role;
