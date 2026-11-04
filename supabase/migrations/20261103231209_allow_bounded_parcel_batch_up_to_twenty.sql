-- Reconstructed from the already applied Supabase migration 20261103231209.
-- Bounded two-concurrent-request parcel worker introduced a 20-detail upper limit.
alter table public.parcel_import_control
  drop constraint parcel_import_control_max_requests_per_run_check;
alter table public.parcel_import_control
  add constraint parcel_import_control_max_requests_per_run_check
  check (max_requests_per_run between 1 and 20);
