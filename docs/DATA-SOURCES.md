# Live parcel API implementation — 2026-11-21

Live Punjab BhuNaksha endpoints integrated behind Kisaan's Netlify adapter: `getMapPlots`, `getPlotAtXY`, `getPlotInfo`, restricted `PLOT_LIST` WMS. Their public sources use fixed `https://gisbhunaksha.punjab.gov.in`, village GIS codes from Kisaan's published registry, source plot IDs and exact source khasra strings; no arbitrary HTTP URL is supplied by a client. The adapters return guarded parcel details and parse plain-text `Owner Name`, `Owner Share`, `Khewat No`, `Land Type`, `Field Area` blocks without interpreting ownership-share scope. The direct source contract was previously observed on real Punjab samples (M1.2); current API unit tests use mocks. **Android real-device integration is not yet verified.**

`LENGTH_KRM` remains an original WMS image. No source numeric per-edge dimensions are fabricated; Punjab BhuNaksha does not label the map-area unit in the parcel response. Land details show a separate square-foot estimate from the parcel outline using the metre-based UTM zone 43N viewing coordinates, only when the outline agrees with the original map-area value. The original BhuNaksha value is preserved. The estimate is for map viewing. Punjab service and record availability can change, so show clear availability/freshness notices. Live owner-name cross-parcel search remains unverified and must not be represented as available.

# Punjab data sources

## Confirmed services

| Service | Confirmed role | Kisaan status |
| --- | --- | --- |
| `VILLAGE_MAP` WMS | Renders cadastral lines and khasra numbers as a map image. | Integrated for one hardcoded village in M0 through `/api/punjab/wms`. |
| `getVVVVExtentGeoref` | Village extent/georeference service. | M1 sampled native bounds, GIS codes, attribution, null extents, and a conflict with the hierarchy's map flag; not integrated. |
| `Levels/count`, `ListsAfterLevel`, `levelsFromGiscode` | Administrative directory and GIS-code reverse lookup. | M1 confirmed five levels in three sampled districts; see [discovery](research/M1-VILLAGE-DIRECTORY-DISCOVERY.md). |
| `getPlotAtXY` | Finds a plot at map coordinates. | Confirmed available; not integrated. |
| `getPlotInfo` | Retrieves plot details. | Confirmed available; not integrated. |
| `ScalarDatahandler` (`OP=4`, `OP=5`) | Finds plot data by native XY or plot number, including optional PNIU and free-text revenue information. | M1.2 sampled two parcels; not integrated. |
| `getPointsfromPNIU` | Looks up a PNIU within a village and returns native/geographic-looking plot coordinates. | M1.2 sampled two PNIUs; geographic accuracy unverified; not integrated. |
| `getLayers` | Lists master, derived and theme layers, their IDs, geometry types and styles. | M1.2 compared two villages; not integrated. |

The confirmed WMS upstream is `https://gisbhunaksha.punjab.gov.in/WMS`. The working M0 request uses WMS 1.3.0 `GetMap`, PNG, transparent `VILLAGE_MAP` layer/style, state `03`, GIS code `0808904533628011`, empty `overlay_codes`, and an EPSG:3857 label. The M0 extent and exact fixed parameters are in `src/punjab/config.ts`. [M1 discovery](research/M1-VILLAGE-DIRECTORY-DISCOVERY.md) records the observed directory/extent POST parameters, response formats, and reliability limits as of 2026-10-07. Reuse terms and statewide coverage remain unresolved; parcel REST contracts are not documented by M1. The native coordinate system remains unverified and M0 behavior is unchanged.

The current WMS image is a rendered map, not a locally maintained parcel registry. Kisaan must request Punjab WMS and REST data through its own controlled adapter/API rather than directly from web or mobile clients. Do not bulk-download parcel data. Do not introduce ownership data or functionality without explicit approval.

[M1.1 validation](research/M1.1-MAP-AVAILABILITY-ALIGNMENT.md) confirms that village `949176` renders cadastral content despite `hasData:false`, while null-extent `30351` returns a transparent PNG in the tested regional view. Four nearby village rasters form a coherent local mosaic with small seam gaps/overlaps; statewide alignment remains unverified. The larger M0 rectangle is exactly reproducible as a legacy OpenLayers fitted/expanded WMS request BBOX. Production M0 parameters and behavior remain unchanged.

[M1.2 capability catalog](research/M1.2-BHUNAKSHA-CAPABILITY-CATALOG.md) documents bounded live parcel, layer, PNIU and geographic-display contracts. Clicked parcels can return WKT geometry, area and an internal ID; owner/revenue entries arrive as unstructured plain text with no observed record date, and a valid parcel can have empty owner information. Source `LENGTH_KRM`, Karam border labels and normalized border labels differ; their legal meaning and full unit mapping remain unresolved. Same-owner highlighting was blank in both samples. PNIU geographic coordinates are an upstream display path, not proof of GPS accuracy. No ownership feature or storage choice follows from this research.

[M2A geographic WMS validation](research/M2A-NATIVE-MAP-VALIDATION.md) found real M0 cadastral pixels with WMS 1.1.1, `SRS=EPSG:4326` and longitude-latitude BBOX. Both tested WMS 1.3.0 axis-order variants returned transparent PNGs. The separate mobile tile adapter uses only that bounded, fixed-village contract. This is geographic display evidence, not GPS or survey accuracy.

[M2B registry validation](research/M2B-REGISTRY-VALIDATION.md) implements the approved Supabase administrative sample. Six seed rows come from M1's exact hierarchy/extent evidence; no statewide crawl or parcel ingestion occurred. On 2026-10-17, separate `srs=4326` extent and WMS 1.1.1 XYZ tile checks visibly confirmed cadastral content for `30352` and `949176`. The latter's exact GIS code `01001010090949176` is **17 characters**, correcting the scope document's earlier length statement. M0 plus these two villages are raster-eligible; two other seed villages retain native extent verification only, and `30351` remains searchable with an unavailable map.

The project owner explicitly approved `Nanoharni` and `Muzaffar Pur` as romanized search aliases on 2026-10-17. Their provenance identifies them as human-reviewed aliases, not official English source names. The other records have no invented aliases. Licensing/reuse, general geographic alignment, coverage and provider rate limits remain unresolved. Raw attribution HTML is preserved as evidence in the database but never rendered into app HTML.

## Approved backend bulk parcel ingestion (2026-11-01)

The project owner separately authorized the BhuNaksha parcel acquisition workflow described in [Statewide Parcel Import](research/STATEWIDE-PARCEL-IMPORT.md). `POST /rest/MapInfo/getMapPlots` supplies two parallel arrays, `id` (unique source feature ID) and `kide` (possibly duplicate/blank khasra label). `POST /rest/MapInfo/getPlotInfo` with state, GIS code, both `plotno` and `plotid` retrieves matching feature geometry, area and sometimes raw revenue-owner text. The importer preserves each source ID and raw text, treats blanks as unknown features (not assumed legal parcels), and keeps owner shares unverified. This backend ingestion approval supersedes the historic no-bulk-download directive above; downstream legal/survey assertions, publication, and upstream reuse/access issues remain unresolved.

## Original Karam map annotations — verified raster-only pilot (2026-11-20)

BhuNaksha `getLayers(TABLE_LAYER_MASTER)` provides `LENGTH_KRM` (master ID `c8JskKkQTvyWcMpKwtkg0Q`, geometry type `MULTILINESTRING`) for Nanoharni and Chuharpur, Gurdaspur. Isolated WMS `OVERLAY_LAYER` requests with `overlay_codes=<ID>,` and source-derived bounds returned **nontransparent** 256×256 PNGs in both the previously proven native WMS format (1.3.0) and mobile geographic format (1.1.1 EPSG:4326). Pixel evidence and exact limitations are in [district pilot](research/DISTRICT-FIRST-CORE-IMPORT.md).

The controlled Netlify adapter adds a single named optional `length-krm` source overlay for **published/raster-verified Nanoharni only**. Client code cannot supply layer IDs, GIS codes, WMS style, coordinates outside allowed tile bounds, or arbitrary upstream URLs. The mobile viewer and M0 web proof render source-backed labels separately over the base village map when enabled.

This is an image layer, **not a structured original numeric per-parcel length dataset**. `parcel_measurements` is not populated by these PNGs, and the layer must not be used to claim verified survey dimensions or on-ground GPS accuracy. Missing ownership stays distinct from failed ownership retrieval.

## Reuse and emergency backup publication (2026-11-20)

Stored BhuNaksha polygons and raw owner text can support a technically independent Kisaan map. A service-only function verifies the exact saved village source inventory and produces owner-free native or geographic GeoJSON, including original khasra labels, source map-area values and checked-at timestamps. It never calls BhuNaksha. The initial public-facing backup route is **off by default** while the appropriate Punjab data-reuse/license and privacy conditions are checked; do not infer permission from simply having imported the records. Punjab government's general copyright policy references proper permission and attribution, while NIC's generic BhuNaksha policy may not govern the Punjab dataset. Original LENGTH_KRM labels are currently rendered as BhuNaksha images, not independently stored; their fallback status must remain unavailable.
