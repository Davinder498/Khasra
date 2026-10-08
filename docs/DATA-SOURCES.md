# Punjab data sources

## Confirmed services

| Service | Confirmed role | Kisaan status |
| --- | --- | --- |
| `VILLAGE_MAP` WMS | Renders cadastral lines and khasra numbers as a map image. | Integrated for one hardcoded village in M0 through `/api/punjab/wms`. |
| `getVVVVExtentGeoref` | Village extent/georeference service. | M1 sampled native bounds, GIS codes, attribution, null extents, and a conflict with the hierarchy's map flag; not integrated. |
| `Levels/count`, `ListsAfterLevel`, `levelsFromGiscode` | Administrative directory and GIS-code reverse lookup. | M1 confirmed five levels in three sampled districts; see [discovery](research/M1-VILLAGE-DIRECTORY-DISCOVERY.md). |
| `getPlotAtXY` | Finds a plot at map coordinates. | Confirmed available; not integrated. |
| `getPlotInfo` | Retrieves plot details. | Confirmed available; not integrated. |

The confirmed WMS upstream is `https://gisbhunaksha.punjab.gov.in/WMS`. The working M0 request uses WMS 1.3.0 `GetMap`, PNG, transparent `VILLAGE_MAP` layer/style, state `03`, GIS code `0808904533628011`, empty `overlay_codes`, and an EPSG:3857 label. The M0 extent and exact fixed parameters are in `src/punjab/config.ts`. [M1 discovery](research/M1-VILLAGE-DIRECTORY-DISCOVERY.md) records the observed directory/extent POST parameters, response formats, and reliability limits as of 2026-10-07. Reuse terms and statewide coverage remain unresolved; parcel REST contracts are not documented by M1. The native coordinate system remains unverified and M0 behavior is unchanged.

The current WMS image is a rendered map, not a locally maintained parcel registry. Kisaan must request Punjab WMS and REST data through its own controlled adapter/API rather than directly from web or mobile clients. Do not bulk-download parcel data. Do not introduce ownership data or functionality without explicit approval.

[M1.1 validation](research/M1.1-MAP-AVAILABILITY-ALIGNMENT.md) confirms that village `949176` renders cadastral content despite `hasData:false`, while null-extent `30351` returns a transparent PNG in the tested regional view. Four nearby village rasters form a coherent local mosaic with small seam gaps/overlaps; statewide alignment remains unverified. The larger M0 rectangle is exactly reproducible as a legacy OpenLayers fitted/expanded WMS request BBOX. Production M0 parameters and behavior remain unchanged.
