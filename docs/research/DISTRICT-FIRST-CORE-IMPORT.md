# District-first complete core-data import — Gurdaspur reference pilot

Updated 2026-11-18. **The user chose Gurdaspur (08) as the first production district.** Earlier Jalandhar/Muzaffar Pur investigations remain useful reference evidence, but **Jalandhar is not the active district**.

## Product acceptance contract

Work one district at a time, one village at a time. Retain all existing source plot IDs and polygons. For each village, acquire and account for: (1) source plot identity and **original** khasra label, including duplicates and blanks; (2) original WKT polygon and transformed viewing geometry; (3) source-reported area with source units/limitations; (4) original Karam measurements where reliably exposed by BhuNaksha; and (5) available owner text, family relationships, shares and khewat. PNIU and other optional metadata are enrichment. Source IDs are not the same as khasra numbers. No GPS/survey-grade or authoritative title claim.

**A missing source ownership response is permitted**. Classify `owner_source_empty` distinctly from HTTP/server/parsing errors; both yield a user-facing 'Ownership data not available' without asserting unowned land. Source may add ownership later. Do not fabricate original Karam dimensions from computed geometry.

Village acceptance has separate gates: valid source inventory/geometry, ownership retrieval classified, measurement source form verified or a documented exception, and source unit provenance. District acceptance additionally requires reconciliation with a separate official village register, not merely matching the BhuNaksha hierarchy count. No automatic next district without review.

## First controlled reference: Nanoharni (ਨਾਨੋਹਾਰਨੀ), Gurdaspur

- GIS code `0808904533628011`, original district code `08`, village UUID `565eb9e2-e822-4a13-826a-fdac55f6a2d5`.
- Already saved: **688/688 source features and valid polygons**; source areas 688; 652 nonempty khasra labels, 36 source-blank labels (preserved).
- Before the owner recheck: 515 parcels with owner details, 165 source-empty, eight upstream error strings.
- A deliberately bounded, authenticated retry of **eight** previously erroneous source features returned HTTP 200 with **eight genuinely empty source ownership fields**; owner classification is now **515 owner-available, 173 source-empty, zero outstanding errors for Nanoharni** (at the observed time). The old raw `info` error strings were safely replaced with the new source response, preserving polygon source fields, and the existing owner parser and audit trigger ran.
- Original source numeric Karam dimensions: **none imported** (`parcel_measurements` empty for this village). Source's `TABLE_LAYER_MASTER` list returned 27 layers and explicitly included `LENGTH_KRM` with `geometryType=MULTILINESTRING`. This proves the layer is listed, **not** a structured per-parcel numeric length retrieval contract. Requests resembling standard WMS GetCapabilities/GetFeatureInfo on this portal returned `image/png`, not a structured feature response. A rendered overlay can be assessed for display separately; don't treat this as surveyed numeric edge length.
- Source area values are present; the official area unit contract is not yet verified. `formatedArea` is the spelling supplied by the upstream service. Edge Function v8 maps it correctly to `formatted_area_raw` for new feature imports. **All 50,291 previously imported parcels have also had this dedicated formatted-area column backfilled from their preserved raw source JSON** without new BhuNaksha requests (migration `20261119010715`).

## Implemented production safeguards

- Supabase `district_core_import_plan` now has exactly one active district (`08`), with `advance_enabled=false`; historical Jalandhar plan remains inactive.
- Supabase `village_core_source_capabilities` records confirmed layer catalog evidence, and `village_core_import_audit` reconciles geometry, area and owner coverage distinctly from original measurements.
- `parcel_core_data_status` includes the source-blank khasra classification; the after-upsert `kisaan_parcel_sync_core_status` trigger updates category status on new writes for the active district.
- `kisaan_parcel_claim_next_village` is strictly limited to candidate villages in a currently active **and separately approved** district. Existing depth-five successful directory GIS-code gating and single-flight lease remain mandatory.
- Deployed Edge Function `import-bhunaksha-parcels` v8 refuses work outside the active district, uses the real upstream `formatedArea`, and **will not mark geometry-only success as complete core data or hand off**. Incomplete core data causes `review` with explicit reason.
- New private one-village source catalog probe and bounded owner-recheck function use the existing hashed cron token and fixed project/village IDs; neither has a scheduled Cron.
- **Updated 2026-11-19:** After a 10-detail verified pilot, the existing parcel Cron is running once per minute **only for Chuharpur** (GIS `0808700200428279`, 177 source features), with `max_requests_per_run=10`, `pilot_max_details=177`, and `auto_advance=false`. The Cron SQL condition skips HTTP when the control is disabled, switched away from Chuharpur, or has higher concurrency settings. Once the village's current source inventory is processed, incomplete ownership/measurement gates force `review` and disable the worker automatically. **No other district/village is automatically claimed.** The incomplete Jalandhar checkpoint was preserved in `review` rather than discarded. The engineering target of 40 complete parcels/min is NOT deployed or proven.
- The village directory Cron remains separately configured; 13,092 successfully resolved village codes were observed previously, but unresolved source directory entries are tracked separately.

## Remaining before enabling automated Gurdaspur progression

1. Confirm a reliable source approach for original Karam dimensions (structured numerical retrieval or explicitly source-backed on-map overlay), with verifiable mapping to parcel/edge when numerical. If only imagery exists, store this as evidence of overlay availability, with no fabricated per-edge data.
2. **Done:** preserve the paused Jalandhar checkpoint and run the 10-record fresh-village Chuharpur pilot. **In progress:** allow the same bounded worker to finish its 177 source features, then review its core-data coverage before any new village is claimed.
3. Introduce independent, bounded refresh for owner/source-empty fields as BhuNaksha expands coverage; do not treat blank ownership as proof that the parcel is unowned.
4. Validate the per-district official village master and source availability; reconcile source inventory/geometry to all known feature IDs and review unknown/failed/invalid records rather than skipping them.
5. Demonstrate a sustained 10 complete records/minute *including* measurement work before scaling toward 20, 25–30, and at most an engineered 40/min ceiling; obtain clarity about public bulk reuse terms and source throttling.

No public UI change, statewide import restart, rate increase above ten per minute, or PR merge is part of this stage.


## Live fresh-village source pilot — Chuharpur, Gurdaspur (2026-11-19)

- Village `ਚੁਹਡ਼ਪੁਰ-`, GIS code `0808700200428279`, UUID `7c395cd9-be96-4fd8-8c61-90e2cc5d6051`, district `08`. It was a new, source-eligible candidate, not one of the 48 already imported villages.
- `getMapPlots` inventory was saved successfully as **177** distinct source feature IDs. Existing source plot IDs and exact khasra labels preserved, and a dedicated `parcel_core_data_status` record is created per stored parcel through the database trigger.
- The first 10 `getPlotInfo` details completed with HTTP 200, ten valid native/geographic polygons and source areas, seven owner-available parcels, three owner-source-empty, zero source errors. The control paused automatically at ten for inspection and was subsequently enabled to complete this **same** village via the existing once-per-minute Cron at a ten-details-per-run ceiling. The Cron SQL checks both current village and enabled state; the lease prevents overlapping runs.
- As of the checkpoint during this implementation, progress had reached at least 60 completed parcel details with no error in recent responses. This is a point-in-time count, not evidence of the entire village's completeness.
- An authenticated layer probe returned **12** master layers for Chuharpur, including `LENGTH_KRM` with geometry type `MULTILINESTRING`. The plot-report HTML for khasra `1//15` also provides a selectable `LENGTH_KRM` overlay. Earlier standard WMS `GetFeatureInfo`-style requests returned PNG, not numeric feature records; *no verified direct structured original Karam measurement acquisition exists*. The UI may later display authentic source imagery/overlay with attribution, but no numeric per-edge length should be fabricated from the polygon.
- A user-facing `Ownership data not available` notice is appropriate for empty source ownership; source errors remain distinct internally and eligible for controlled rechecks. If source itself is incomplete, the village can be geometry-complete with documented core-coverage exceptions, but it cannot be described as full original-measurement import until the source contract is verified.

**Safety status:** the active district is Gurdaspur only, district advancement is disabled, and there is only one bounded parcel worker; the separate village-directory Cron was not changed. The four-hour health-brief automation exists but was found **disabled**; its prompt was updated to reflect the new worker state without changing its disabled status or its schedule.

### Area and projection consistency check

A source-versus-geometry computation across the imported Chuharpur and Nanoharni parcels found `map_area_raw` numerically equal to `gis.st_area(native_geometry)` within rounding precision. The raw native PostGIS geometry has SRID **0** (unknown), while transformed viewing geometry is tagged EPSG:4326. Previous bounded research found EPSG:32643 projection mathematically consistent with selected Punjab BhuNaksha geographic values, but this **does not independently certify the cadastral datum, official area unit, or legal acreage**. Preserve original source area fields and unit confidence instead of silently asserting legal measurements.

### Correctness hardening — acceptance criteria (Nov 19)

The `village_core_import_audit.fully_resolved_core` gate was tightened to require *each source feature* to have a valid source identity, preserved khasra status (including legitimate blanks), a valid polygon, stored source area **with verified units**, ownership classified as `acquired` or `source_empty`, and original measurements classified as `acquired` or `source_empty`. Merely removing `pending` rows is no longer sufficient: explicit `retrieval_failed` and `needs_review` measurement statuses cannot pass. A new `area_units_verified` audit count shows the unit-check gap. This intentionally keeps Chuharpur core acceptance false even if all 177 geometries import successfully.

## Completed Chuharpur source-feature reconciliation and original-layer map implementation (2026-11-20)

Live database verification confirms **177/177** Chuharpur source feature identities processed and stored, **177/177** native/geographic polygons and source areas present, zero queued/failed detail records and zero unresolved ownership-source errors. Ownership is **99 source-available / 78 source-empty**; 16 source features have an originally blank khasra label and remain distinct by source feature ID. The worker stopped automatically in `review`, with `enabled=false` and `auto_advance=false`; the existing one-minute Cron is still registered but its SQL guard prevents dispatch while the worker is disabled.

**Original Karam layer proof:** A bounded, authenticated source diagnostic tested the upstream `OVERLAY_LAYER` using the real master-layer ID for `LENGTH_KRM` against source-derived native and geographic bounds. Both formats returned valid RGBA PNGs with nontransparent pixels for each village: Nanoharni (native **1,056**, geographic **1,060** pixels), Chuharpur (native **1,628**, geographic **1,404** pixels), from 256×256 samples. This proves an original source-backed **map overlay** is renderable in Kisaan's existing geographic/mobile and native/web viewing adapters. It does **not** establish map-to-survey alignment, numeric Karam values per edge, or source completeness for every plot.

The private `village_core_source_capabilities` records for these two samples now explicitly say `measurement_contract_status='raster_only'` with acquisition evidence. A separate protected `village_core_source_review` view confirms the Chuharpur inventory/owner records are reconciled and it is **eligible for documented source-limitation review**, not fully numerically measured. Numeric `parcel_measurements` still contains **zero** records.

**App integration on this PR:** `netlify/functions/village-tiles.ts` now accepts only the exact optional `overlay=length-krm` parameter for a previously raster-verified, published **Nanoharni** village. GIS code, layer ID, styles, CRS, bounds and tile resolution are server owned. `netlify/functions/punjab-wms.ts` supports the same tightly constrained source layer for the original single-village web viewer. The mobile and web viewers have a show/hide original annotation toggle with clear non-survey disclaimers. Other villages remain disabled until equivalent source-pixel and map-bounds verification. No raw owner data or unrestricted WMS endpoint is exposed to clients.

**Remaining before second village:** maintain a review log of original measurements as raster-only (not numeric), validate the app's manual map rendering on mobile and web, and preserve the distinction between source-complete inventory and incomplete numeric measurements. Do not mark Gurdaspur complete, do not claim 40/min capacity, and do not change the approved district automatically. The existing four-hour scheduled report task's enabled/disabled state is intentionally unchanged.
