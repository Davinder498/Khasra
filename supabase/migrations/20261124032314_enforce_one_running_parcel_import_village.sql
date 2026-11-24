-- Applied to dedicated Khasra Supabase as migration 20261124032314.
-- The existing active-district index and singleton worker are retained.
-- Enforce at most one running village even if a competing operator/job tries to claim another.
create unique index if not exists one_running_parcel_import_village on public.parcel_village_queue (status) where status = 'running';
