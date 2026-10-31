create table public.parcel_village_queue (
 village_id uuid primary key references public.villages(id),
 status text not null default 'candidate' check(status in ('candidate','ready','running','review','complete','blocked')),
 source_inventory_count integer check(source_inventory_count is null or source_inventory_count>=0),
 last_error text,last_checked_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index parcel_village_queue_status_idx on public.parcel_village_queue(status,created_at);
alter table public.parcel_village_queue enable row level security;
revoke all on public.parcel_village_queue from public,anon,authenticated;
insert into public.parcel_village_queue(village_id,status,source_inventory_count,last_error)
select v.id,case when pc.village_id is not null then 'review' else 'candidate' end,
case when pc.village_id is not null then pc.inventory_count else null end,
case when pc.village_id is not null then pc.last_error else null end
from public.villages v left join public.parcel_import_control pc on pc.village_id=v.id
on conflict(village_id) do nothing;
create function public.kisaan_queue_new_village() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.parcel_village_queue(village_id,status) values(new.id,'candidate') on conflict(village_id) do nothing;
 return new;
end $$;
revoke all on function public.kisaan_queue_new_village() from public,anon,authenticated;
create trigger kisaan_village_parcel_queue_trg after insert on public.villages
for each row execute function public.kisaan_queue_new_village();