-- Applied in Khasra production Supabase (version 20261119091344).
-- Chuharpur-only pilot: keep the existing one-minute parcel Cron but suppress
-- HTTP dispatch whenever the approved village worker is paused or reconfigured.
do $$
declare parcel_job bigint; original_command text; guarded_command text;
begin
 select jobid,command into parcel_job,original_command from cron.job
 where jobname='kisaan-muzaffarpur-parcel-pilot';
 if parcel_job is null or original_command not like 'select net.http_post(%' then
  raise exception 'Unexpected parcel Cron job or command';
 end if;
 if position('where exists (select 1 from public.parcel_import_control' in lower(original_command))>0 then
  return;
 end if;
 guarded_command := regexp_replace(original_command,';[[:space:]]*$','')
  || E'\nwhere exists (select 1 from public.parcel_import_control c'
  || E' where c.id=true and c.enabled=true and c.auto_advance=false'
  || E' and c.max_requests_per_run<=10 and c.village_id='
  || E'''7c395cd9-be96-4fd8-8c61-90e2cc5d6051''::uuid);';
 perform cron.alter_job(job_id:=parcel_job,command:=guarded_command);
end $$;
