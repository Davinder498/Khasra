-- Additional non-destructive search key: ignores all Latin vowels and treats
-- v/w similarly, making Dhilwan/Dhilvan, Kalanaur/Kalanor, North/Narath searchable.
-- This is NOT a new official English village name and does not alter source names,
-- GIS identities, earlier generated fields, or private parcel data.
alter table public.village_directory add column english_phonetic_key text
generated always as (
  replace(regexp_replace(
    regexp_replace(lower(public.kisaan_romanize_gurmukhi(name_raw)),
      '[^a-z0-9]+','','g'),
    '[aeiou]','','g'),'w','v')
) stored;

create or replace function public.search_village_directory(
 p_query text default null,p_district text default null,p_tehsil text default null,p_limit integer default 20
)
returns setof public.village_directory
language plpgsql stable security invoker set search_path = ''
as $$
declare
  q text := public.registry_normalize(p_query);
  ascii_query text := regexp_replace(coalesce(lower(p_query),''),'[^a-z0-9]+','','g');
  roman_key text := replace(ascii_query,'a','');
  phonetic_key text := replace(regexp_replace(ascii_query,'[aeiou]','','g'),'w','v');
begin
  if p_limit is null or p_limit < 1 or p_limit > 20
    or (p_query is not null and (length(trim(p_query)) < 2 or length(p_query) > 80 or q = ''))
    or (p_district is not null and p_district !~ '^[0-9]{2}$')
    or (p_tehsil is not null and (p_district is null or p_tehsil !~ '^[0-9]{3}$')) then
    raise exception 'Invalid directory search' using errcode='22023';
  end if;
  return query select v.* from public.village_directory v
    where (p_district is null or v.district_code=p_district)
      and (p_tehsil is null or v.tehsil_code=p_tehsil)
      and (q is null or strpos(v.name_normalized,q)>0
        or strpos(v.gis_code,q)>0 or strpos(v.village_code,q)>0
        or (length(ascii_query)>=2 and strpos(regexp_replace(v.english_auto,'[^a-z0-9]+','','g'),ascii_query)>0)
        or (length(roman_key)>=2 and strpos(v.english_key,roman_key)>0)
        or (length(phonetic_key)>=3 and strpos(v.english_phonetic_key,phonetic_key)>0))
    order by case
      when v.name_normalized=q or v.gis_code=q or v.village_code=q
        or (length(ascii_query)>=2 and regexp_replace(v.english_auto,'[^a-z0-9]+','','g')=ascii_query)
        or (length(roman_key)>=2 and v.english_key=roman_key)
        or (length(phonetic_key)>=3 and v.english_phonetic_key=phonetic_key) then 0
      when starts_with(v.name_normalized,q)
        or (length(ascii_query)>=2 and starts_with(regexp_replace(v.english_auto,'[^a-z0-9]+','','g'),ascii_query))
        or (length(roman_key)>=2 and starts_with(v.english_key,roman_key))
        or (length(phonetic_key)>=3 and starts_with(v.english_phonetic_key,phonetic_key)) then 1 else 2 end,
      v.name_normalized collate "C",v.district_code,v.tehsil_code,
      v.kanungo_code,v.patwar_code,v.village_code,v.id
    limit p_limit;
end;
$$;
