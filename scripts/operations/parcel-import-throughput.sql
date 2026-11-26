-- Read-only; successful saves are parcel source_checked_at, not Cron dispatches.
with minutes as (
 select date_trunc('minute',source_checked_at) as minute,count(*) as saves
 from public.parcels where source_checked_at>=now()-interval '4 hours' group by 1
), worker as (
 select max_requests_per_run from public.parcel_import_control where id=true
)
select statement_timestamp() as checked_at,
 (select max_requests_per_run from worker) as configured_cap,
 count(*) as productive_minutes,
 coalesce(sum(saves),0) as successful_save_records,
 round(avg(saves),2) as saves_per_productive_minute,
 max(saves) as peak_saves_per_minute,
 count(*) filter(where saves>=(select max_requests_per_run from worker)) as minutes_at_cap
from minutes;
-- Dispatch results can include multiple jobs. Report only response categories, never contents.
select count(*) filter(where content like '%"status":"progress"%') as progress_responses,
 count(*) filter(where content like '%"status":"retry_delay"%') as retry_delay_responses,
 count(*) filter(where content like '%"status":"waiting_retry"%') as waiting_retry_responses,
 count(*) filter(where content like '%"status":"source_backoff"%') as source_backoff_responses,
 count(*) filter(where timed_out) as dispatch_timeouts
from net._http_response where created>now()-interval '4 hours';
