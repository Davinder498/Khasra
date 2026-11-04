-- Applied on Khasra at version 20261104152515.
-- Reuse the existing parcel Cron job, which is historically named Muzaffar Pur
-- but dynamically selects the current village through parcel_import_control.
-- The village-directory Cron schedule remains unchanged.
do $$
declare parcel_job_id bigint;
begin
 select jobid into parcel_job_id from cron.job
 where jobname='kisaan-muzaffarpur-parcel-pilot';
 if parcel_job_id is null then raise exception 'Expected existing parcel Cron job missing';end if;
 perform cron.alter_job(job_id:=parcel_job_id,schedule:='* * * * *',active:=true);
end $$;
