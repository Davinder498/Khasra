create or replace function public.kisaan_parcel_save_and_checkpoint(p_row jsonb,p_attempts integer,p_token text)
returns void language plpgsql security invoker set search_path='' as $$
declare vid uuid; sid text; checked timestamptz; expected_label text;
begin
 vid:=(p_row->>'village_id')::uuid; sid:=p_row->>'source_plot_id'; checked:=(p_row->>'source_checked_at')::timestamptz;
 if vid is null or sid is null or checked is null or p_attempts is null or p_attempts<0
    or jsonb_typeof(p_row->'source_data') is distinct from 'object'
    or (p_row->'source_data'->>'plotid') is distinct from sid
    or coalesce(p_row->>'geometry_wkt_raw','') not like 'MULTIPOLYGON%' then
  raise exception 'Invalid parcel checkpoint input' using errcode='22023';
 end if;
 perform 1 from public.parcel_import_control c where c.id=true and c.enabled
    and c.phase='details' and c.village_id=vid and c.lease_token=p_token
    and c.lease_expires_at>clock_timestamp() for share;
 if not found then raise exception 'Parcel run lease changed' using errcode='55000'; end if;
 select i.plot_no_raw into expected_label from public.parcel_import_inventory i
    where i.village_id=vid and i.source_plot_id=sid and i.status='queued' and i.attempts=p_attempts for update;
 if not found or expected_label is distinct from (p_row->>'plot_no_raw') then
  raise exception 'Parcel inventory checkpoint changed' using errcode='55000';
 end if;
 insert into public.parcels(village_id,source_plot_id,plot_no_raw,geometry_wkt_raw,area_raw,map_area_raw,formatted_area_raw,source_data,source_checked_at,record_status)
 values(vid,sid,expected_label,p_row->>'geometry_wkt_raw',p_row->>'area_raw',p_row->>'map_area_raw',p_row->>'formatted_area_raw',p_row->'source_data',checked,'unverified')
 on conflict(village_id,source_plot_id) do update set
  plot_no_raw=excluded.plot_no_raw,geometry_wkt_raw=excluded.geometry_wkt_raw,
  area_raw=excluded.area_raw,map_area_raw=excluded.map_area_raw,formatted_area_raw=excluded.formatted_area_raw,
  source_data=excluded.source_data,source_checked_at=excluded.source_checked_at,record_status=excluded.record_status;
 update public.parcel_import_inventory set status='done',attempts=p_attempts+1,source_checked_at=checked,last_error=null
 where village_id=vid and source_plot_id=sid;
end $$;
revoke all on function public.kisaan_parcel_save_and_checkpoint(jsonb,integer,text) from public,anon,authenticated;
grant execute on function public.kisaan_parcel_save_and_checkpoint(jsonb,integer,text) to service_role;
