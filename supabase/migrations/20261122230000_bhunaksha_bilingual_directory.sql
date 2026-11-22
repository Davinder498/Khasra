-- Add SAFE, derived display/search fields to the existing read-only source directory.
-- Source villages.name_raw, gis codes, and private parcel/ownership tables are unchanged.
-- Numeric suffixes (e.g. Uggi-1/Uggi-2, 20-21) remain part of the source label.
create or replace function public.kisaan_clean_bhunaksha_name(raw text)
returns text language sql immutable strict parallel safe set search_path=''
as $$
  select coalesce(nullif(trim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(normalize(raw,NFC),'imported[[:space:].-]*$','','gi'),
          '[.]{2,}',' ','g'),
        '^[[:space:].-]+|[[:space:].-]+$','','g'),
      '[[:space:]]+',' ','g')
  ),''),trim(raw));
$$;

create or replace function public.kisaan_romanize_gurmukhi(raw text)
returns text language plpgsql immutable strict parallel safe set search_path=''
as $$
declare
  s text := public.kisaan_clean_bhunaksha_name(raw);
  result text := '';
  i int := 1;
  n int := length(s);
  ch text;
  following text;
  after_following text;
  stem text;
  mark text;
  word_start boolean := true;
begin
  while i<=n loop
    ch:=substr(s,i,1);
    following:=case when i<n then substr(s,i+1,1) else '' end;
    stem:=case ch
    when 'ਕ' then 'k'
    when 'ਖ' then 'kh'
    when 'ਗ' then 'g'
    when 'ਘ' then 'gh'
    when 'ਙ' then 'ng'
    when 'ਚ' then 'ch'
    when 'ਛ' then 'chh'
    when 'ਜ' then 'j'
    when 'ਝ' then 'jh'
    when 'ਞ' then 'ny'
    when 'ਟ' then 't'
    when 'ਠ' then 'th'
    when 'ਡ' then 'd'
    when 'ਢ' then 'dh'
    when 'ਣ' then 'n'
    when 'ਤ' then 't'
    when 'ਥ' then 'th'
    when 'ਦ' then 'd'
    when 'ਧ' then 'dh'
    when 'ਨ' then 'n'
    when 'ਪ' then 'p'
    when 'ਫ' then 'f'
    when 'ਬ' then 'b'
    when 'ਭ' then 'bh'
    when 'ਮ' then 'm'
    when 'ਯ' then 'y'
    when 'ਰ' then 'r'
    when 'ਲ' then 'l'
    when 'ਵ' then 'v'
    when 'ਸ਼' then 'sh'
    when 'ਸ਼' then 'sh'
    when 'ਸ' then 's'
    when 'ਹ' then 'h'
    when 'ਲ਼' then 'l'
    when 'ੜ' then 'r'
    when 'ਖ਼' then 'kh'
    when 'ਗ਼' then 'gh'
    when 'ਜ਼' then 'z'
    when 'ਫ਼' then 'f'
    when '੝' then 'rh'
    else null end;
    if stem is not null then
      if following='਼' then
        stem:=coalesce(case ch
    when 'ਡ' then 'r'
    when 'ਢ' then 'rh'
    when 'ਜ' then 'z'
    when 'ਫ' then 'f'
    when 'ਖ' then 'kh'
    when 'ਗ' then 'gh'
    when 'ਲ' then 'l'
    when 'ਸ' then 'sh'
    else null end,stem);
        i:=i+1;
        following:=case when i<n then substr(s,i+1,1) else '' end;
      end if;
      mark:=case following
    when 'ਾ' then 'a'
    when 'ਿ' then 'i'
    when 'ੀ' then 'i'
    when 'ੁ' then 'u'
    when 'ੂ' then 'u'
    when 'ੇ' then 'e'
    when 'ੈ' then 'ai'
    when 'ੋ' then 'o'
    when 'ੌ' then 'au'
    else null end;
      if mark is not null then
        result:=result||stem||mark;
        i:=i+1;
      elsif following='੍' then
        result:=result||stem;
        i:=i+1;
      elsif following in ('ੰ','ਂ') then
        result:=result||stem||'a';
      else
        after_following:=case when i+1<n then substr(s,i+2,1) else '' end;
        -- Punjabi schwa is often omitted. Add only in likely syllable breaks,
        -- and keep a vowel-insensitive searchable key for alternate spellings.
        if word_start and following~'^[ਕ-ਹੜਖ਼-ਜ਼ਫ਼੝]$'
          or following~'^[ਕ-ਹੜਖ਼-ਜ਼ਫ਼੝]$' and
             (after_following='' or after_following~'^[[:space:].,-]$')
          or ch='ਹ' and following='ਡ' and after_following='਼'
        then result:=result||stem||'a';
        else result:=result||stem;
        end if;
      end if;
      word_start:=false;
    else
      mark:=case ch
    when 'ਅ' then 'a'
    when 'ਆ' then 'a'
    when 'ਇ' then 'i'
    when 'ਈ' then 'i'
    when 'ਉ' then 'u'
    when 'ਊ' then 'u'
    when 'ਏ' then 'e'
    when 'ਐ' then 'ai'
    when 'ਓ' then 'o'
    when 'ਔ' then 'au'
    when 'ੳ' then 'u'
    when 'ੲ' then 'i'
    when 'ਾ' then 'a'
    when 'ਿ' then 'i'
    when 'ੀ' then 'i'
    when 'ੁ' then 'u'
    when 'ੂ' then 'u'
    when 'ੇ' then 'e'
    when 'ੈ' then 'ai'
    when 'ੋ' then 'o'
    when 'ੌ' then 'au'
    when 'ੰ' then 'n'
    when 'ਂ' then 'n'
    when 'ਃ' then 'h'
    when '੦' then '0'
    when '੧' then '1'
    when '੨' then '2'
    when '੩' then '3'
    when '੪' then '4'
    when '੫' then '5'
    when '੬' then '6'
    when '੭' then '7'
    when '੮' then '8'
    when '੯' then '9'
    else null end;
      if mark is not null then
        result:=result||mark;
        word_start:=false;
      elsif ch='ੱ' then
        -- Gurmukhi addak doubles the next consonant: ਉੱਗੀ -> uggi.
        mark:=case following
          when 'ਕ' then 'k'
          when 'ਖ' then 'kh'
          when 'ਗ' then 'g'
          when 'ਘ' then 'gh'
          when 'ਚ' then 'ch'
          when 'ਛ' then 'chh'
          when 'ਜ' then 'j'
          when 'ਝ' then 'jh'
          when 'ਟ' then 't'
          when 'ਠ' then 'th'
          when 'ਡ' then 'd'
          when 'ਢ' then 'dh'
          when 'ਤ' then 't'
          when 'ਥ' then 'th'
          when 'ਦ' then 'd'
          when 'ਧ' then 'dh'
          when 'ਨ' then 'n'
          when 'ਪ' then 'p'
          when 'ਫ' then 'f'
          when 'ਬ' then 'b'
          when 'ਭ' then 'bh'
          when 'ਮ' then 'm'
          when 'ਯ' then 'y'
          when 'ਰ' then 'r'
          when 'ਲ' then 'l'
          when 'ਵ' then 'v'
          when 'ਸ' then 's'
          when 'ਸ਼' then 'sh'
          when 'ਹ' then 'h'
          when 'ੜ' then 'r'
          when 'ਣ' then 'n'
          else null end;
        if mark is not null then result:=result||mark; end if;
      elsif ch in ('਼','੍') then
        null; -- diacritics already handled with the preceding syllable
      elsif ch~'^[[:space:]]$' then
        result:=result||' ';
        word_start:=true;
      elsif ch~'^[a-zA-Z0-9()/.,-]$' then
        result:=result||lower(ch);
        word_start:=ch in ('-','/','(',')',',','.');
      else
        -- Keep unexpected source symbols visible for manual correction,
        -- rather than silently fabricating letters or altering source data.
        result:=result||ch;
      end if;
    end if;
    i:=i+1;
  end loop;
  return trim(regexp_replace(result,'[[:space:]]+',' ','g'));
end;
$$;

alter table public.village_directory
  add column name_display text generated always as (public.kisaan_clean_bhunaksha_name(name_raw)) stored,
  add column english_auto text generated always as (public.kisaan_romanize_gurmukhi(name_raw)) stored,
  add column english_key text generated always as (
    replace(regexp_replace(public.kisaan_romanize_gurmukhi(name_raw),'[^a-z0-9]+','','g'),'a','')
  ) stored;

-- Keep deterministic, bounded source-name, GIS-code and approximate Latin search.
-- English results are machine transliterations, NOT official village English names.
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
        or (length(roman_key)>=2 and strpos(v.english_key,roman_key)>0))
    order by case
      when v.name_normalized=q or v.gis_code=q or v.village_code=q
        or (length(ascii_query)>=2 and regexp_replace(v.english_auto,'[^a-z0-9]+','','g')=ascii_query)
        or (length(roman_key)>=2 and v.english_key=roman_key) then 0
      when starts_with(v.name_normalized,q)
        or (length(ascii_query)>=2 and starts_with(regexp_replace(v.english_auto,'[^a-z0-9]+','','g'),ascii_query))
        or (length(roman_key)>=2 and starts_with(v.english_key,roman_key)) then 1 else 2 end,
      v.name_normalized collate "C",v.district_code,v.tehsil_code,
      v.kanungo_code,v.patwar_code,v.village_code,v.id
    limit p_limit;
end;
$$;

-- No public execute on the data-generation helpers. This avoids unnecessary
-- public function exposure; public only reads derived directory columns.
revoke all on function public.kisaan_clean_bhunaksha_name(text),
  public.kisaan_romanize_gurmukhi(text) from public,anon,authenticated;
