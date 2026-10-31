-- Reconstructed from deployed Supabase migration 20261031104232.
alter table public.parcel_import_control drop constraint parcel_import_control_pilot_max_details_check;
alter table public.parcel_import_control add constraint parcel_import_control_pilot_max_details_check check(pilot_max_details between 1 and 478);
CREATE OR REPLACE FUNCTION public.kisaan_parcel_parse_ownership()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare raw_info text:=coalesce(new.source_data->>'info',''); b text; owner_name text; n integer:=0;
begin
 delete from public.parcel_ownership_entries where parcel_id=new.id;
 if btrim(raw_info)='' then return new;end if;
 for b in select btrim(x) from regexp_split_to_table(raw_info,E'\\r?\\n-{10,}\\r?\\n') x loop
 if b='' or position('Owner Name:' in b)=0 then continue;end if;
 owner_name:=nullif(btrim(split_part(split_part(b,'Owner Name:',2),E'\n',1)),'');
 if owner_name is null then continue;end if;
 n:=n+1;
 insert into public.parcel_ownership_entries(parcel_id,source_ordinal,owner_full_name_raw,owner_share_raw,khewat_no_raw,land_type_raw,field_area_raw,source_entry_text,share_scope)
 values(new.id,n,owner_name,
 nullif(btrim(split_part(split_part(b,'Owner Share:',2),E'\n',1)),''),
 nullif(btrim(split_part(split_part(b,'Khewat No:',2),E'\n',1)),''),
 nullif(btrim(split_part(split_part(b,'Land Type:',2),E'\n',1)),''),
 nullif(btrim(split_part(split_part(b,'Field Area:',2),E'\n',1)),''),
 b,'unverified');
 end loop;return new;
end $function$;

CREATE OR REPLACE FUNCTION public.kisaan_parcel_set_geometry()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.geometry_wkt_raw is null or btrim(new.geometry_wkt_raw)='' then
 new.native_geometry:=null;new.geographic_geometry:=null;new.geographic_status:='unverified';
 else
 new.native_geometry:=gis.st_geomfromtext(new.geometry_wkt_raw,0);
 if gis.st_geometrytype(new.native_geometry)<>'ST_MultiPolygon' or not gis.st_isvalid(new.native_geometry) then raise exception 'Invalid source geometry';end if;
 new.geographic_geometry:=gis.st_transform(gis.st_setsrid(new.native_geometry,32643),4326);
 new.geographic_status:='source_transformed';
 end if;
 return new;
end $function$;
create trigger kisaan_parcel_set_geometry_trg before insert or update of geometry_wkt_raw on public.parcels for each row execute function public.kisaan_parcel_set_geometry();
create trigger kisaan_parcel_parse_ownership_trg after insert or update of source_data on public.parcels for each row execute function public.kisaan_parcel_parse_ownership();
revoke all on function public.kisaan_parcel_set_geometry(),public.kisaan_parcel_parse_ownership() from public,anon,authenticated;
update public.parcels set geometry_wkt_raw=geometry_wkt_raw,source_data=source_data where geometry_wkt_raw is not null;
