-- Applied to dedicated Khasra Supabase as migration 20261124033548.
-- Increase the bounded per-minute batch from 10 to 15, retaining all other gates.
do $speed$
declare
 f text;
 j text;
 changed integer;
begin
 if not pg_try_advisory_xact_lock(260,20261121) then raise exception 'Backup handoff busy'; end if;
 select pg_get_functiondef('public.kisaan_backup_advance_one_gurdaspur_village()'::regprocedure) into f;
 if (length(f)-length(replace(f,'max_requests_per_run=10','')))/length('max_requests_per_run=10') <> 1 then
  raise exception 'Unexpected handoff configuration';
 end if;
 select command into j from cron.job where jobid=2 and jobname='kisaan-muzaffarpur-parcel-pilot' and active and schedule='* * * * *';
 if j is null or (length(j)-length(replace(j,'max_requests_per_run between 1 and 10','')))/length('max_requests_per_run between 1 and 10')<>1 then
  raise exception 'Unexpected cron configuration';
 end if;
 if (select count(*) from public.district_core_import_plan where is_active)<>1
 or not exists(select 1 from public.district_core_import_plan where district_code='08' and is_active and not advance_enabled)
 then raise exception 'District isolation failed'; end if;
 update public.parcel_import_control c set max_requests_per_run=15
 where c.id=true and c.enabled and not c.auto_advance and c.phase='details'
 and c.max_requests_per_run=10 and c.last_error is null
 and exists(select 1 from public.villages v join public.parcel_village_queue q on q.village_id=v.id
  where v.id=c.village_id and v.district_code='08' and q.status='running' and q.next_attempt_at<=now())
 and not exists(select 1 from public.parcel_import_inventory i where i.village_id=c.village_id
  and (i.status='failed' or i.last_error like '%Source HTTP 429%' or i.last_error like '%Source HTTP 403%'));
 get diagnostics changed=row_count;
 if changed<>1 then raise exception 'Current worker not eligible for bounded speed increase'; end if;
 execute replace(f,'max_requests_per_run=10','max_requests_per_run=15');
 perform cron.alter_job(job_id=>2,command=>replace(j,'max_requests_per_run between 1 and 10','max_requests_per_run between 1 and 15'));
end $speed$;
