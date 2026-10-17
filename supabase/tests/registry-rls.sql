-- Run as the database administrator. All fixtures and changes roll back.
begin;
insert into public.villages (district_code,tehsil_code,kanungo_code,patwar_code,village_code,gis_code,
  district_name_raw,tehsil_name_raw,kanungo_name_raw,patwar_name_raw,name_raw,source_observed_at,
  source_evidence,attribution,use_notice,published)
values ('99','999','999','999','99999','9999999999999999','TEST ONLY','TEST ONLY','TEST ONLY','TEST ONLY',
  'M2B private regression fixture',now(),'{}','TEST ONLY','TEST ONLY',false);
insert into public.village_aliases(village_id,name_raw,language,alias_type,provenance,reviewed_at,published)
select id,'M2B private alias','en','human_reviewed','TEST ONLY',now(),true from public.villages where gis_code='9999999999999999';

set local role anon;
do $$ declare t text; p text; command text; begin
  if (select count(*) from public.villages) <> 6 or (select count(*) from public.village_aliases) <> 2 then
    raise exception 'RLS publication filtering failed';
  end if;
  if exists(select 1 from public.search_villages('M2B private')) then raise exception 'Private search leak'; end if;
  if (select count(*) from public.search_villages('Nanoharni')) <> 1 then raise exception 'Public alias read failed'; end if;
  if (select count(*) from public.search_villages('ਨਾਨੋਹਾਰਨੀ')) <> 1 then raise exception 'Gurmukhi search failed'; end if;
  foreach t in array array['villages','village_aliases'] loop
    foreach p in array array['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] loop
      if has_table_privilege(current_user,'public.'||t,p) then raise exception 'Excessive grant: % %',t,p; end if;
    end loop;
    foreach command in array array['insert into public.'||t||' default values',
      'update public.'||t||' set published=false','delete from public.'||t] loop
      begin execute command; raise exception 'Mutation unexpectedly allowed: %',command;
      exception when insufficient_privilege then null; end;
    end loop;
  end loop;
end $$;
reset role;

set local role authenticated;
do $$ declare t text; p text; command text; begin
  if (select count(*) from public.villages) <> 6 or (select count(*) from public.village_aliases) <> 2 then
    raise exception 'Authenticated publication filtering failed';
  end if;
  foreach t in array array['villages','village_aliases'] loop
    foreach p in array array['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] loop
      if has_table_privilege(current_user,'public.'||t,p) then raise exception 'Excessive grant: % %',t,p; end if;
    end loop;
    foreach command in array array['insert into public.'||t||' default values',
      'update public.'||t||' set published=false','delete from public.'||t] loop
      begin execute command; raise exception 'Mutation unexpectedly allowed: %',command;
      exception when insufficient_privilege then null; end;
    end loop;
  end loop;
end $$;
reset role;
rollback;
select 'Registry RLS and grants passed; fixtures rolled back' as result;
