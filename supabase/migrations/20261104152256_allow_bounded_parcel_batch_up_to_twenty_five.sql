-- Live Khasra migration 20261104152256.
-- Limit is still enforced by the worker and configurable in the one-row control.
alter table public.parcel_import_control
  drop constraint parcel_import_control_max_requests_per_run_check;
alter table public.parcel_import_control
  add constraint parcel_import_control_max_requests_per_run_check
  check (max_requests_per_run between 1 and 25);
