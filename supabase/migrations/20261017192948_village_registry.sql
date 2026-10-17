-- M2B: bounded administrative registry, no parcel/ownership storage.
create or replace function public.registry_normalize(value text)
returns text language sql immutable strict parallel safe security invoker set search_path = ''
as $$ select trim(regexp_replace(lower(normalize(value, NFC)), '[[:space:].’''-]+', ' ', 'g')) $$;

create or replace function public.registry_valid_bounds(b double precision[], geographic boolean)
returns boolean language sql immutable strict parallel safe security invoker set search_path = ''
as $$ select coalesce(array_ndims(b) = 1 and array_lower(b, 1) = 1 and array_length(b, 1) = 4
  and not exists (select 1 from unnest(b) n where n is null or not (n > '-Infinity'::float8 and n < 'Infinity'::float8))
  and b[1] < b[3] and b[2] < b[4]
  and (not geographic or (b[1] >= -180 and b[3] <= 180 and b[2] > -85.05112878 and b[4] < 85.05112878)), false) $$;

create table public.villages (
  id uuid primary key default gen_random_uuid(),
  state_code text not null default '03' check (state_code = '03'),
  district_code text not null check (district_code ~ '^[0-9]{2}$'),
  tehsil_code text not null check (tehsil_code ~ '^[0-9]{3}$'),
  kanungo_code text not null check (kanungo_code ~ '^[0-9]{3}$'),
  patwar_code text not null check (patwar_code ~ '^[0-9]{3}$'),
  village_code text not null check (village_code ~ '^[0-9]{1,12}$'),
  gis_code text not null unique check (gis_code ~ '^[0-9]{15,17}$'),
  district_name_raw text not null check (length(trim(district_name_raw)) between 1 and 160),
  tehsil_name_raw text not null check (length(trim(tehsil_name_raw)) between 1 and 160),
  kanungo_name_raw text not null check (length(trim(kanungo_name_raw)) between 1 and 160),
  patwar_name_raw text not null check (length(trim(patwar_name_raw)) between 1 and 160),
  name_raw text not null check (length(trim(name_raw)) between 1 and 160),
  name_normalized text generated always as (public.registry_normalize(name_raw)) stored,
  native_bounds double precision[] check (public.registry_valid_bounds(native_bounds, false)),
  native_crs text not null default 'native-unverified' check (native_crs = 'native-unverified'),
  geographic_bounds double precision[] check (public.registry_valid_bounds(geographic_bounds, true)),
  map_status text not null default 'unverified' check (map_status in ('unverified','extent_verified','raster_verified','unavailable')),
  source_has_data boolean,
  source_observed_at timestamptz not null check (source_observed_at >= '2000-01-01'::timestamptz and source_observed_at <= now() + interval '1 day'),
  verified_at timestamptz check (verified_at >= '2000-01-01'::timestamptz and verified_at <= now() + interval '1 day'),
  verification_method text,
  verification_evidence jsonb not null default '{}'::jsonb check (jsonb_typeof(verification_evidence) = 'object'),
  source_evidence jsonb not null check (jsonb_typeof(source_evidence) = 'object'),
  attribution text not null check (length(trim(attribution)) > 0),
  use_notice text not null check (length(trim(use_notice)) > 0),
  published boolean not null default false,
  unique (state_code, district_code, tehsil_code, kanungo_code, patwar_code, village_code),
  check (map_status = 'unverified' or (verified_at is not null and verification_method is not null and length(trim(verification_method)) > 0 and verification_evidence <> '{}'::jsonb)),
  check (map_status <> 'extent_verified' or native_bounds is not null),
  check (map_status <> 'raster_verified' or (native_bounds is not null and geographic_bounds is not null))
);

create table public.village_aliases (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references public.villages(id) on delete cascade,
  name_raw text not null check (length(trim(name_raw)) between 2 and 160),
  name_normalized text generated always as (public.registry_normalize(name_raw)) stored,
  language text not null check (language in ('en','pa-Latn','pa-Guru')),
  alias_type text not null check (alias_type in ('human_reviewed','source')),
  provenance text not null check (length(trim(provenance)) > 0),
  reviewed_at timestamptz not null check (reviewed_at >= '2000-01-01'::timestamptz and reviewed_at <= now() + interval '1 day'),
  published boolean not null default false,
  unique (village_id, name_normalized, language)
);

create index villages_browse_idx on public.villages (district_code, tehsil_code, name_normalized, id) where published;
create index villages_name_prefix_idx on public.villages (name_normalized text_pattern_ops) where published;
create index village_aliases_village_idx on public.village_aliases (village_id);
create index village_aliases_name_prefix_idx on public.village_aliases (name_normalized text_pattern_ops) where published;
-- Substring matching scans this deliberately small sample; revisit with measured registry scale.

alter table public.villages enable row level security;
alter table public.village_aliases enable row level security;
revoke all on public.villages, public.village_aliases from public, anon, authenticated;
grant select on public.villages, public.village_aliases to anon, authenticated;
create policy published_villages on public.villages for select to anon, authenticated using (published);
create policy published_aliases on public.village_aliases for select to anon, authenticated
using (published and exists (select 1 from public.villages v where v.id = village_id and v.published));

create function public.search_villages(p_query text default null, p_district text default null,
  p_tehsil text default null, p_limit integer default 20)
returns setof public.villages language plpgsql stable security invoker set search_path = ''
as $$
declare q text := public.registry_normalize(p_query);
begin
  if p_limit is null or p_limit < 1 or p_limit > 20
    or (p_query is not null and (length(trim(p_query)) < 2 or length(p_query) > 80 or q = ''))
    or (p_district is not null and p_district !~ '^[0-9]{2}$')
    or (p_tehsil is not null and (p_district is null or p_tehsil !~ '^[0-9]{3}$')) then
    raise exception 'Invalid registry search' using errcode = '22023';
  end if;
  return query select v.* from public.villages v
  where v.published and (p_district is null or v.district_code = p_district)
    and (p_tehsil is null or v.tehsil_code = p_tehsil)
    and (q is null or strpos(v.name_normalized, q) > 0 or strpos(v.gis_code, q) > 0 or strpos(v.village_code, q) > 0
      or exists (select 1 from public.village_aliases a where a.village_id = v.id and a.published and strpos(a.name_normalized, q) > 0))
  order by case when v.name_normalized = q or v.gis_code = q or v.village_code = q
      or exists (select 1 from public.village_aliases a where a.village_id = v.id and a.published and a.name_normalized = q) then 0
    when starts_with(v.name_normalized, q)
      or exists (select 1 from public.village_aliases a where a.village_id = v.id and a.published and starts_with(a.name_normalized, q)) then 1 else 2 end,
    v.name_normalized collate "C", v.district_code, v.tehsil_code, v.kanungo_code, v.patwar_code, v.village_code, v.id
  limit p_limit;
end $$;

create function public.browse_village_regions(p_district text default null)
returns table(code text, name text) language plpgsql stable security invoker set search_path = ''
as $$ begin
  if p_district is not null and p_district !~ '^[0-9]{2}$' then
    raise exception 'Invalid district' using errcode = '22023';
  end if;
  return query select case when p_district is null then v.district_code else v.tehsil_code end,
    min(case when p_district is null then v.district_name_raw else v.tehsil_name_raw end)
    from public.villages v where v.published and (p_district is null or v.district_code = p_district)
    group by 1 order by 1 limit 100;
end $$;

revoke all on function public.registry_normalize(text), public.registry_valid_bounds(double precision[], boolean),
  public.search_villages(text,text,text,integer), public.browse_village_regions(text) from public, anon, authenticated;
grant execute on function public.registry_normalize(text), public.registry_valid_bounds(double precision[], boolean),
  public.search_villages(text,text,text,integer), public.browse_village_regions(text) to anon, authenticated;
