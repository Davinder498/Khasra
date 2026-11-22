-- Applied to dedicated Khasra Supabase; historical source is migration 20261122020056.
-- Reviewed goal: backup-import progression within Gurdaspur only, source-inventory checked,
-- no fake numeric Karam completeness and no source-publication permission implied.

-- A separate, private emergency-backup checkpoint. Does NOT mark complete core
-- measurements or publish any saved parcel/owner data to API clients.
create table if not exists public.village_emergency_backup_audit (
 village_id uuid primary key references public.villages(id),
 district_code text not null check (district_code='08'),
 source_feature_count int not null check (source_feature_count>0 and source_feature_count<=10000),
 owner_entry_parcels int not null check (owner_entry_parcels>=0),
 owner_source_empty int not null check (owner_source_empty>=0),
 original_karam_independent boolean not null default false check (original_karam_independent=false),
 last_source_check timestamptz,
 backup_status text not null default 'parcel_shapes_areas_and_available_owners_saved',
 assessed_at timestamptz not null default now(),
 constraint backup_owner_coverage check (owner_entry_parcels+owner_source_empty=source_feature_count)
);
alter table public.village_emergency_backup_audit enable row level security;
revoke all on public.village_emergency_backup_audit from public,anon,authenticated;
-- Only the internally scheduled DB role can run the handoff.
create or replace function public.kisaan_backup_advance_one_gurdaspur_village()
returns text language plpgsql security invoker set search_path to ''
as $$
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
 if not found then return 'unresolved_source_or_geometry_gaps'; end if;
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
 -- Candidate village must have a verified depth-5 GIS code and no imported
 -- features. Do not skip any unresolved review of the CURRENT village.
 select q.village_id into next_id
 from public.parcel_village_queue q
 join public.villages v on v.id=q.village_id
 where v.district_code='08' and q.status='candidate' and q.next_attempt_at<=now()
  and v.gis_code ~ '^[0-9]{15,17}$'
  and exists(select 1 from public.bhunaksha_import_nodes n
    where n.depth=5 and n.status='done' and n.gis_code=v.gis_code)
  and not exists(select 1 from public.parcels p where p.village_id=q.village_id)
  and not exists(select 1 from public.parcel_import_inventory i where i.village_id=q.village_id)
 order by v.gis_code,q.created_at
 for update of q skip locked limit 1;
 if next_id is null then return 'no_source_resolved_candidate_in_gurdaspur'; end if;
 update public.parcel_village_queue
 set status='running',failure_count=0,last_error=null,next_attempt_at=now(),updated_at=now()
 where village_id=next_id and status='candidate';
 if not found then raise exception 'Cannot claim backup candidate';end if;
 update public.parcel_import_control
 set village_id=next_id,enabled=true,phase='inventory',
   inventory_count=null,pilot_max_details=10000,max_requests_per_run=10,
   auto_advance=false,last_error=null,last_run_at=null,
   lease_token=null,lease_expires_at=null
 where id=true and enabled=false and phase='review' and auto_advance=false;
 if not found then raise exception 'Backup control changed during handoff';end if;
 return 'gurdaspur_candidate_claimed';
end $$;
revoke all on function public.kisaan_backup_advance_one_gurdaspur_village() from public,anon,authenticated;
-- Existing one-per-minute Cron performs one guarded source-batch OR one
-- private, fully reconciled, district-restricted backup handoff, not both.
select cron.alter_job(job_id=>2,command=>$job$
do $dispatch$
begin
 if exists(
  select 1 from public.parcel_import_control c
  join public.villages v on v.id=c.village_id
  join public.parcel_village_queue q on q.village_id=c.village_id
  where c.id=true and c.enabled=true and c.auto_advance=false
    and c.phase in ('inventory','details')
    and c.max_requests_per_run between 1 and 10
    and c.pilot_max_details between 1 and 10000
    and v.district_code='08' and q.status='running'
    and exists(select 1 from public.district_core_import_plan d
      where d.district_code='08' and d.is_active)
 ) then
  perform net.http_post(
   url:='https://vyszgrzpkdjrdmhizqyr.supabase.co/functions/v1/import-bhunaksha-parcels',
   headers:=jsonb_build_object('Content-Type','application/json','x-kisaan-cron-token',
      (select decrypted_secret from vault.decrypted_secrets where name='kisaan_bhunaksha_cron_token' limit 1)),
   body:='{}'::jsonb,timeout_milliseconds:=45000);
 elsif exists(select 1 from public.parcel_import_control c where c.id=true
  and c.enabled=false and c.phase='review' and c.auto_advance=false
  and c.lease_token is null) then
  perform public.kisaan_backup_advance_one_gurdaspur_village();
 end if;
end $dispatch$;
$job$);

