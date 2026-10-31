alter table public.parcels drop constraint parcels_village_id_plot_no_raw_key;
alter table public.parcels drop constraint parcels_plot_no_raw_check;
alter table public.parcels add constraint parcels_plot_no_raw_check check (length(plot_no_raw)<=128);
alter table public.parcels add constraint parcels_source_plot_id_required check (source_plot_id is not null and length(trim(source_plot_id))>0);
alter table public.parcels add constraint parcels_village_source_id_unique unique(village_id,source_plot_id);
create index parcels_village_plot_number_idx on public.parcels(village_id,plot_no_raw);
create table public.parcel_import_inventory (
  village_id uuid not null references public.villages(id),
  source_plot_id text not null,
  plot_no_raw text not null default '',
  source_ordinal integer not null check(source_ordinal>0),
  status text not null default 'queued' check(status in ('queued','done','failed','unresolved')),
  attempts integer not null default 0,
  last_error text,
  next_attempt_at timestamptz not null default now(),
  source_checked_at timestamptz,
  primary key(village_id,source_plot_id),
  unique(village_id,source_ordinal)
);
create index parcel_import_inventory_queue_idx on public.parcel_import_inventory(status,next_attempt_at,source_ordinal);
alter table public.parcel_import_inventory enable row level security;
revoke all on public.parcel_import_inventory from public,anon,authenticated;
create table public.parcel_import_control (
  id boolean primary key default true check(id),
  village_id uuid not null references public.villages(id),
  enabled boolean not null default false,
  phase text not null default 'inventory' check(phase in ('inventory','details','complete','review')),
  max_requests_per_run integer not null default 2 check(max_requests_per_run between 1 and 2),
  pilot_max_details integer not null default 10 check(pilot_max_details between 1 and 10),
  inventory_count integer,
  last_run_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
alter table public.parcel_import_control enable row level security;
revoke all on public.parcel_import_control from public,anon,authenticated;
insert into public.parcel_import_control(village_id) values('b8f9288f-4ae9-4924-ad58-4634cd525821');