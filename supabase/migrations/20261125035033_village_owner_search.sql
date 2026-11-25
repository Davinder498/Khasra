create or replace function public.kisaan_village_owner_search(
  p_village_id uuid, p_name text, p_owner_key text, p_offset integer
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  checked_at timestamptz;
  items jsonb;
  page_size constant integer := 30;
begin
  if p_village_id is null or p_offset is null or p_offset < 0 or p_offset > 300000
     or (p_name is null) = (p_owner_key is null)
     or (p_name is not null and length(p_name) not between 2 and 120)
     or (p_owner_key is not null and p_owner_key !~ '^[0-9a-f]{64}$') then
    raise exception 'Invalid owner search';
  end if;

  -- This audit distinguishes entries absent in BhuNaksha from failed imports.
  if not exists (
    select 1 from public.village_core_source_review a
    join public.parcel_village_reconciliation r using(village_id)
    where a.village_id = p_village_id and a.source_inventory_and_owner_reconciled
      and r.ready_for_source_review
  ) then
    return jsonb_build_object('available', false);
  end if;

  select min(p.source_checked_at) into checked_at
  from public.parcels p where p.village_id = p_village_id;

  if p_name is not null then
    select coalesce(jsonb_agg(jsonb_build_object('key', name_key, 'fullName', full_name)
      order by full_name collate "C"), '[]'::jsonb) into items
    from (
      select distinct btrim(o.owner_full_name_raw) collate "C" as full_name,
             encode(sha256(convert_to(btrim(o.owner_full_name_raw), 'UTF8')), 'hex') as name_key
      from public.parcels p
      join public.parcel_ownership_entries o on o.parcel_id = p.id
      where p.village_id = p_village_id and p.record_status <> 'source_absent'
        and strpos(o.owner_name_normalized, public.registry_normalize(p_name)) > 0
        and public.registry_normalize(p_name) <> ''
      order by full_name offset p_offset limit page_size + 1
    ) names;
  else
    select coalesce(jsonb_agg(plot order by khasra collate "C", plot_id collate "C"), '[]'::jsonb)
      into items
    from (
      select p.plot_no_raw as khasra, p.source_plot_id as plot_id,
        jsonb_build_object(
          'plotId', p.source_plot_id, 'khasra', p.plot_no_raw,
          'records', jsonb_agg(distinct jsonb_build_object('share', o.owner_share_raw, 'khewat', o.khewat_no_raw))
        ) as plot
      from public.parcels p
      join public.parcel_ownership_entries o on o.parcel_id = p.id
      where p.village_id = p_village_id and p.record_status <> 'source_absent'
        and encode(sha256(convert_to(btrim(o.owner_full_name_raw), 'UTF8')), 'hex') = p_owner_key
      group by p.id, p.plot_no_raw, p.source_plot_id
      order by p.plot_no_raw collate "C", p.source_plot_id collate "C"
      offset p_offset limit page_size + 1
    ) plots;
  end if;

  return jsonb_build_object(
    'available', true, 'checkedAt', checked_at,
    'items', items - page_size,
    'nextOffset', case when jsonb_array_length(items) > page_size then p_offset + page_size end
  );
end;
$$;

revoke all on function public.kisaan_village_owner_search(uuid,text,text,integer) from public, anon, authenticated;
grant execute on function public.kisaan_village_owner_search(uuid,text,text,integer) to service_role;
