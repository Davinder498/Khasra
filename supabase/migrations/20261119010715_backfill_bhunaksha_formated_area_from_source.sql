-- Applied in the Khasra production project; backfilled 50,291 legacy source records.
-- Live data backfill already run and verified (50,291 records); keep idempotent for clean replays.
update public.parcels
set formatted_area_raw = source_data->>'formatedArea'
where formatted_area_raw is null
 and source_data ? 'formatedArea'
 and nullif(btrim(source_data->>'formatedArea'),'') is not null;
