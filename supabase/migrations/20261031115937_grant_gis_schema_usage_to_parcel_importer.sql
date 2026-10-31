-- Applied in the dedicated Khasra Supabase project on 2026-10-31.
-- The parcel geometry trigger invokes functions in the gis extension schema.
-- service_role needs schema USAGE; anon and authenticated remain without it.
grant usage on schema gis to service_role;
