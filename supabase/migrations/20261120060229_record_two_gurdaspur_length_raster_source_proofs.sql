-- Applied in dedicated Khasra Supabase (version 20261120060229).
-- Mark original LENGTH_KRM as source-backed RASTER ONLY for the two pixel-verified
-- Gurdaspur samples. This does not generate numeric lengths or certify ground accuracy.
update public.village_core_source_capabilities c
set source_layer_status='raster_only',
 measurement_contract_status='raster_only',
 source_layer_metadata=coalesce(c.source_layer_metadata,'{}'::jsonb) ||
 jsonb_build_object('measurement_overlay_validation',
  jsonb_build_object(
  'source','BhuNaksha WMS OVERLAY_LAYER LENGTH_KRM',
  'source_format','WMS 1.1.1 EPSG:4326 and native WMS 1.3.0 image/png',
  'numeric_edge_lengths_extracted',false,
  'geographic_wms_nontransparent_pixels',case when v.gis_code='0808904533628011' then 1060 else 1404 end,
  'native_wms_nontransparent_pixels',case when v.gis_code='0808904533628011' then 1056 else 1628 end,
  'verified_at','2026-11-20',
  'limitations','Raster pixel presence, not per-parcel numeric lengths or survey validation'))
from public.villages v
where c.village_id=v.id
 and v.gis_code in ('0808904533628011','0808700200428279')
 and c.length_krm_layer_code='LENGTH_KRM'
 and c.measurement_contract_status in ('unverified','raster_only');
