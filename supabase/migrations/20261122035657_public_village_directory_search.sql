-- Public village directory is a deliberately narrow, read-only projection of
-- the imported village registry. It does NOT publish private parcel/owner data,
-- source evidence, unverified map bounds, or source access credentials.
-- Existing published-only map/parcel RLS remains unchanged.
create table public.village_directory (
  id uuid primary key references public.villages(id) on delete cascade,
  name_raw text not null,
  name_normalized text not null,
  village_code text not null,
  gis_code text not null,
  district_code text not null,
  district_name_raw text not null,
  tehsil_code text not null,
  tehsil_name_raw text not null,
  kanungo_code text not null,
  kanungo_name_raw text not null,
  patwar_code text not null,
  patwar_name_raw text not null,
  map_status text not null check(map_status in ('unverified','raster_verified'))
);
create index village_directory_name_prefix_idx on public.village_directory (name_normalized text_pattern_ops);
create index village_directory_region_idx on public.village_directory (district_code,tehsil_code,name_normalized,id);
create index village_directory_gis_idx on public.village_directory (gis_code);

alter table public.village_directory enable row level security;
revoke all on public.village_directory from public, anon, authenticated;
grant select on public.village_directory to anon, authenticated;
create policy village_directory_public_read on public.village_directory for select
  to anon, authenticated using (true);

-- A source row is not a verified map. Only already published,
-- raster-verified villages may carry a "verified map" marker in search.
insert into public.village_directory (
 id,name_raw,name_normalized,village_code,gis_code,district_code,district_name_raw,
 tehsil_code,tehsil_name_raw,kanungo_code,kanungo_name_raw,patwar_code,patwar_name_raw,map_status
)
select id,name_raw,name_normalized,village_code,gis_code,district_code,district_name_raw,
 tehsil_code,tehsil_name_raw,kanungo_code,kanungo_name_raw,patwar_code,patwar_name_raw,
 case when published and map_status='raster_verified' then 'raster_verified' else 'unverified' end
from public.villages;

-- Internal importer updates keep the public directory current. Public callers
-- cannot invoke the trigger function or write to either table.
create function public.kisaan_sync_village_directory()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.village_directory (
    id,name_raw,name_normalized,village_code,gis_code,district_code,district_name_raw,
    tehsil_code,tehsil_name_raw,kanungo_code,kanungo_name_raw,patwar_code,patwar_name_raw,map_status
  ) values (
    new.id,new.name_raw,new.name_normalized,new.village_code,new.gis_code,new.district_code,new.district_name_raw,
    new.tehsil_code,new.tehsil_name_raw,new.kanungo_code,new.kanungo_name_raw,new.patwar_code,new.patwar_name_raw,
    case when new.published and new.map_status='raster_verified' then 'raster_verified' else 'unverified' end
  )
  on conflict (id) do update set
    name_raw=excluded.name_raw,name_normalized=excluded.name_normalized,
    village_code=excluded.village_code,gis_code=excluded.gis_code,
    district_code=excluded.district_code,district_name_raw=excluded.district_name_raw,
    tehsil_code=excluded.tehsil_code,tehsil_name_raw=excluded.tehsil_name_raw,
    kanungo_code=excluded.kanungo_code,kanungo_name_raw=excluded.kanungo_name_raw,
    patwar_code=excluded.patwar_code,patwar_name_raw=excluded.patwar_name_raw,
    map_status=excluded.map_status;
  return new;
end
$$;
revoke all on function public.kisaan_sync_village_directory() from public,anon,authenticated;
create trigger kisaan_village_directory_sync
after insert or update of name_raw,village_code,gis_code,district_code,district_name_raw,
tehsil_code,tehsil_name_raw,kanungo_code,kanungo_name_raw,patwar_code,patwar_name_raw,map_status,published
on public.villages
for each row execute function public.kisaan_sync_village_directory();

create function public.search_village_directory(
 p_query text default null,p_district text default null,p_tehsil text default null,p_limit integer default 20
)
returns setof public.village_directory
language plpgsql stable security invoker set search_path = ''
as $$
declare q text := public.registry_normalize(p_query);
begin
  if p_limit is null or p_limit < 1 or p_limit > 20
    or (p_query is not null and (length(trim(p_query)) < 2 or length(p_query) > 80 or q = ''))
    or (p_district is not null and p_district !~ '^[0-9]{2}$')
    or (p_tehsil is not null and (p_district is null or p_tehsil !~ '^[0-9]{3}$')) then
    raise exception 'Invalid directory search' using errcode = '22023';
  end if;
  return query select v.* from public.village_directory v
  where (p_district is null or v.district_code=p_district)
    and (p_tehsil is null or v.tehsil_code=p_tehsil)
    and (q is null or strpos(v.name_normalized,q)>0
      or strpos(v.gis_code,q)>0 or strpos(v.village_code,q)>0)
  order by case when v.name_normalized=q or v.gis_code=q or v.village_code=q then 0
    when starts_with(v.name_normalized,q) then 1 else 2 end,
    v.name_normalized collate "C",v.district_code,v.tehsil_code,v.kanungo_code,v.patwar_code,v.village_code,v.id
  limit p_limit;
end
$$;

create function public.browse_village_directory(p_district text default null)
returns table(code text,name text)
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if p_district is not null and p_district !~ '^[0-9]{2}$' then
    raise exception 'Invalid district' using errcode = '22023';
  end if;
  return query
    select case when p_district is null then v.district_code else v.tehsil_code end,
           min(case when p_district is null then v.district_name_raw else v.tehsil_name_raw end)
    from public.village_directory v
    where p_district is null or v.district_code=p_district
    group by 1 order by 1 limit 100;
end
$$;

revoke all on function public.search_village_directory(text,text,text,integer),
 public.browse_village_directory(text) from public,anon,authenticated;
grant execute on function public.search_village_directory(text,text,text,integer),
 public.browse_village_directory(text) to anon,authenticated;
