## Live-camera detail coverage and village minimum zoom (2026-11-28)

Issue #31 persisted after PR #30 because Android cached detail visibility in React state: `detailCovered` was set from a single region event, forced true when a PNG download completed, and never cleared when a gesture started. Whenever that flag disagreed with the native camera, the overview was drawn at opacity 0 and only a fragment of the sharper raster remained on the opaque background.

Android now derives detail visibility from the live camera on every render (`detailImageVisible` in `shared/map-image.ts`): the sharper image must have completed its native frame, must have been built for the current zoom, and its immutable extent must still contain the whole camera. A finger gesture hides the sharper raster immediately so the fingers see the permanent village overview, and coverage is re-checked against the live camera just before a newly downloaded image is revealed. The web viewer already derived visibility from the live viewport, so no web change was needed here.

`fitZoomForBounds` derives `Camera.minZoom` from the village's own Web Mercator size and the map area, keeping the village at 60% of the device width (capped by the 24/50 padding and clamped to 12–19). It uses MapLibre's 512 px tile scale, which the device trace confirms: the emulator's 392.73 × 598.18 dp map area spans 0.04296° at MapLibre zoom 12.65 only with 512, and the whole-village fit there is 12.194. For Uggi-1 the 60% target needs only 11.71 on a 412 dp phone, so the existing 12 floor applies and the village fills about 73% of the width. A 256 px assumption - the first attempt - lifted the floor to 12.65, above the fit, and clamped the camera so the village was clipped on both sides; the emulator evidence caught it. The floor is recomputed on layout or orientation changes and never sends a camera command.

The Android gesture job now also fails on rendered coverage: a node verifier measures the rendered raster footprint of every settled screenshot (map area with the floating toolbar and parcel panel excluded, app background treated as no raster) and fails below 45% of the map width, 35% of its height or 30% of its area, and also rejects a `00-overview` baseline that is not a whole-village raster. Coverage is measured against the map area rather than projected camera bounds because MapLibre's reported bounds include camera padding and did not match the rendered scale on the emulator; projecting the village rectangle through those bounds produced false failures on correct screenshots. `KHASRA_ZOOM_EVENT` carries `coverage`, `detail_shown`/`detail_hidden`, `detail_window`, the map viewport and `minimum_zoom`; the trace verifier rejects any frame where `detail_shown` is not fully covered by the detail window and any gesture that ends below `minimum_zoom`. Parcel lookup, selection, saved maps, Karam extent, source identity and business logic are unchanged. Physical Android acceptance for issue #31 is still pending; CI can only prove camera stability, coverage geometry and that a sharper raster was revealed.

---

## Standalone Netlify web app (2026-11-24)

The React app at the site root uses the same first-party village, Karam, parcel and saved-map contracts as Android. OpenLayers renders the permanent whole-village image and requests a sharper, bounded image after a settled gesture. A detail image replaces the overview only while it covers the viewport. When Karam is enabled, the base and annotation images use the same geographic window. The site keeps its map mounted when reviewing a parcel so returning to the map preserves the view. The Android WebView pilot has a separate entry point.

---

## Opt-in Android OpenLayers comparison (2026-11-24)

The owner reports boundary lines temporarily look highlighted/thickened on pan and pinch despite acceptable download speed. The test build uses OpenLayers ImageWMS with 1.5 viewport overscan, rather than manually switching whole-village and detail MapLibre images. It uses a dedicated first-party WebView page, the same controlled village-image endpoint (EPSG:4326, bounded image sizes), existing source Karam layer and source parcel-highlight tiles. The geographic display projection is EPSG:3857, not a claim of reproducing Punjab's native coordinate convention exactly.

Only an explicit Android build with EXPO_PUBLIC_KHASRA_OPENLAYERS_TEST=1 selects the test renderer. Normal builds still use MapLibre; existing native village selection, parcel REST lookup, details and search remain unchanged. The hosted page must be deployed before the test build can render it; it sends only bounded tap coordinates and readiness through a restricted native bridge, never ownership records. No direct device requests to Punjab, database changes, or backup publishing. Initial source failures offer Retry; detail refresh errors are not a claim of fallback parity. The existing native backup mode remains unchanged, but automatic emergency fallback in the OpenLayers pilot is not yet implemented.

Acceptance: compare physical Uggi-1 with official Bhunaksha, same phone/network. Check repeated pinch in/out and pan in all four directions, boundary thickness/flash, label duplication, Karam alignment and toggle, Fit, parcel tap/highlight, khasra search, details, slow/failed source and switching villages. Keep issue #31 open until real-device visuals pass. Do not permanently replace MapLibre until approved.

## One-copy verified WMS image handover in Android (2026-11-23)

After PR #32, Android zoom was stable but native map sharpening was slow. A direct remote MapLibre `ImageSource` experiment exposed a blank-first-frame problem: a `onDidFinishRenderingFrameFully` callback alone does **not** guarantee that a newly inserted remote source bitmap is ready. The accepted candidate therefore fetches each source PNG **once** via Expo FileSystem, stores it as an app-private temporary `file://` URI, and gives that local URI to native MapLibre only after the download has completed and passed bounded size checks. A short local decode handover delay supplements the native fully-rendered-frame event while the permanent overview stays visible; the exact geographic image window/coordinates and one fully opaque source label set are preserved.

Downloading tasks use AbortController cancellation and generation checks so a new gesture supersedes stale requests. The temporary raster cache is bounded (8 completed files), and only public cadastral and original optional Karam PNGs enter it; no owner/parcel results are persisted. Karam overlay and base PNGs share the same original WMS geographic extent. Network timeouts never remove the permanent village overview. The final acceptance test must inspect images, not just camera telemetry.

The image backend resolves the public village directory first for common on-demand villages; raster-verified published bounds are used only when published and directory GIS identities match. Otherwise the official BhuNaksha extent continues to determine allowed request bounds. `Server-Timing` reports the time spent on directory/extent checking and upstream WMS rendering without exposing parcel or owner values. No Netlify caching/rights policies or backup-import scope were changed. Documentation and tests are synchronized with code.

---

## Android staged live-image zoom fallback (2026-11-22)

The owner's Uggi-1 phone video after PR #30 proves that a dynamically bounded WMS image can shrink to a tiny rectangle or become clipped when zoom-out outruns the next request. A 1024-pixel WMS image also enlarges its source-drawn labels during a deeper pinch until it is replaced at the new scale. The previous camera-only fix did not solve source coverage.

The native MapLibre camera remains the first permanent Map child and is never driven by asynchronous image response completion. A fixed, original Punjab WMS *whole-village overview* remains mounted for the selected village. A detail WMS image uses the same restricted server endpoint but is only requested when the view is significantly closer than the village extent. It is requested with greater geographic overscan, preloaded through React Native Image.prefetch, and only displayed when it covers the complete visible viewport and native MapLibre reports its map fully rendered. The overview and detail cadastral / Karam pairs have mutually exclusive opacity, eliminating steady-state doubled numbers. Every new pinch invalidates stale prefetch generations, and a zoom or pan outside the detailed image automatically switches to the full overview rather than displaying a small fragment on empty background. Source layer / GIS identities, Karam semantics, per-parcel REST endpoints and private backups are unchanged.

The view may briefly show a softer overview while the sharper WMS request downloads. Original source-drawn text may resize when its new image is rendered: that is a limitation of image-only WMS, not a change in Khasra identifiers. Code and CI alone must NOT be presented as successful real-device gesture testing. Close issue #31 only after Android two-finger in/out and pan, plus Karam, Fit and parcel selection, have been checked on an actual running app.

---

## Native camera independent of Bhunaksha source image updates (2026-11-22)

MapLibre React Native v11 Camera applies initialViewState when it attaches to the map. Prior to this change, the Camera was placed after conditionally inserted image sources and initialViewState was recreated inline on React renders. Such image-source updates could contribute to unexpected native camera re-attachments and resets. The Camera is now the first permanent Map child, and its initial bounds/padding are memoized by village.

The onRegionDidChange handler now queues a new ImageSource window only after a native gesture or an explicitly tracked programmatic Fit/parcel camera movement. Native region events emitted by image-source updates are ignored. Requests wait for the completed gesture plus a short 180 ms debounce; a new user gesture cancels any queued window change. The image remains georeferenced and scales during pinch zoom without triggering a camera command. Existing windowContainsEnough remains as a guard against redundant WMS requests.

No GIS identity, cadastral source, Karam bounds/format, ownership/parcel behavior or private backup/import changes. The real phone must confirm both map responsiveness and no duplicate numbers before this issue can be marked resolved.

---

## One WMS viewport image instead of multiple independently-labelled tiles (2026-11-22)

Repeated cadastral/khasra numbers and original Karam labels persisted in Android even after disabling cross-fading. The live viewer is changed from separate XYZ WMS requests for each 256px square to `ImageSource` + raster `Layer` in MapLibre React Native v11. A single source image covers the currently visible map extent; after camera movement the image URL and its four geographic corners update, with a modest padded window to avoid refreshing for tiny movements. The map remains pannable/zoomable; original Karam image uses **exactly the same bounds and pixel dimensions** as the cadastral image. Selected-plot highlighted area remains a separate geometry overlay, and emergency saved vector mode is not changed.

`shared/map-image.ts` validates geographic extent, formats stable 1024px-max aspect-aware image windows and determines when the viewport exceeds the current image. The fixed Netlify route `GET /api/punjab/village-image` accepts village UUID, geographic bounds and bounded dimensions only; it uses the existing published village or safe public directory, `onDemandBounds` and original GIS identity to constrain the WMS request, fixes the source domain/params and checks PNG signature, response size and exact dimensions. No additional bulk request, owner lookup, database migration or imagery CDN cache. A source outage produces an error, not an unowned/missing-map claim.

Prior visual diagnostic for Uggi-1 [run 45090299616](https://github.com/Davinder498/Khasra/actions/runs/45090299616) compared multiple source tiles versus a single WMS image for the same area. The user confirmed a persistent native failure after PR #28. A phone test is mandatory to confirm this change actually removes both kinds of duplicate labels, retains readable original annotations, and behaves well on zoom/pan before considering it resolved. This is source-imagery rendering, not survey accuracy or duplicate DB records.

---

## Native WMS label ghosting mitigation (2026-11-22)

MapLibre Android renders Punjab VILLAGE_MAP and original LENGTH_KRM as separate raster layers; both source images already contain their own text. Raster paint default `raster-fade-duration` 300ms blends tiles of different source WMS zoom levels, potentially causing double/ghost labels. The shared Android `cadastralRasterPaint()` disables per-raster fade for the cadastral base, Karam overlay, and selection highlight, while preserving original text and layer alignment. The controlled Uggi-1 comparison [run 45090299616](https://github.com/Davinder498/Khasra/actions/runs/45090299616) compared four XYZ tiles and a single-viewport WMS image, using exactly identical geographic areas for the base and Karam layers; widespread source-side duplicate glyphs were not observed in that sample. Phone validation is still required. If duplication persists in a stationary view, do not mistake it for animation fade; plan a viewport image or pre-rendered metatile approach without sacrificing current map responsiveness.

---

## Dynamic lazy original Karam source capability (2026-11-22)

Once the native MapLibre base map reports its first completed rendering, `mobile/App.tsx` requests `GET /api/villages/karam?village=<uuid>` unless the selected map already has a source-supported Karam overlay. This endpoint resolves the exact original GIS code from `public.village_directory`, checks upstream Punjab BhuNaksha EPSG:4326 extent identity, and retrieves one fixed `OVERLAY_LAYER` / `LENGTH_KRM` transparent whole-village PNG. Bounded format/pixels/nonblank checks establish only **raster annotation availability**. No new requests are made during the initial base-map load. When source markings appear present, it returns a fixed optional overlay tile path and Android shows the existing Karam button. When source returns blank imagery, button remains hidden; transient source failure yields a 503 and does not block the map. Existing three source-evidenced GIS codes retain their immediate path.

The existing tile adapter now allows the fixed original overlay for any validated selected village UUID, rather than a static three-village GIS allowlist. It still fixes source origin, source layer/style/overlay ID, SRS, zoom bounds, tile dimensions and original directory GIS code, rejects arbitrary WMS parameters, validates the selected village's live geographic extent, and checks PNG signatures. Base and annotation tile requests share an identical XYZ-derived BBOX, SRS and dimensions, which preserves coordinate registration at the pixel level, but it does not prove survey-grade accuracy or visually readable numbers. Unsupported imagery does not become synthetic numeric measurements.

Short-lived Netlify CDN caching on the public capability response is 120 seconds when present and 30 seconds when blank; no owner/parcel data or image tile cache is added. Rate limit 40 checks per IP per minute; in-instance bound and result caches have bounded size/TTL. This is not background province-wide crawling or a backup-import change. Before declaring all-Punjab support, manually test multiple unrelated source villages and compare visible labels to Bhunaksha original, including edge alignment at zoom.

---

## Live original Karam overlay — initial additional villages (2026-11-22)

The `VillageMap.measurementTilePath` is exposed for the existing source-backed `LENGTH_KRM` image only when the exact live directory GIS identity has source evidence. The allowlist currently contains Nanoharni (`0808904533628011`), Chuharpur (`0808700200428279`), and Sadhpur (`0201600602337507`), with Sadhpur original WMS overlay evidence recorded in [run 45086783888](https://github.com/Davinder498/Khasra/actions/runs/45086783888). For on-demand selected villages the metadata route returns the same fixed overlay URL only after the normal live bounds/image check. The village-tile route gates overlay requests on the exact source-backed GIS identity and continues fixing WMS layer, style, CRS, dimensions and source hostname.

The Android already has a Karam toggle; no new screen or UI redesign. These are original source-drawn map annotations, not structured numeric edge lengths. Unchecked villages still do not advertise that layer. Further coverage should use a bounded, source-validated, preferably lazy capability check so it does not delay opening the normal live map. No change to private imports or publication/backup controls.

---

# Faster live map opening (2026-11-22)

The first hosted Sadpur cold test took ~3.19 s for metadata and ~2.73 s for a single WMS tile (remote US-based GitHub runner, not phone timings). The Android app previously downloaded its own center map tile, then mounted MapLibre, which fetched the actual tiles again. Android now mounts MapLibre **immediately after trustworthy metadata** and relies on MapLibre's native rendering/error events; it no longer makes the redundant 256px WMS preflight. The map spinner remains until MapLibre reports fully rendered, and the existing source-error/saved-map fallback logic remains inside native map callbacks.

For on-demand villages, the metadata route reads the existing safe directory row first, avoiding a second Supabase read on the common case. It still looks up the separately published registry for verified/Karam records. The whole-village source raster sample is 256px rather than 384px, retaining exact GIS identity, geographic sanity, PNG parsing, image-pixel checks and the bound 2 MB response size. Only successful **public village map metadata** (no owner or parcel details, no cached source PNG) receives a 30-second Netlify CDN/durable cache TTL; the Android/browser response is no-store. This is a short-lived view of live source location, not a permanent offline map or official certification. Source image tiles remain live and uncached by the Khasra CDN. Caching must be assessed under real use and revoked if source terms prohibit it.

Existing internal map verification and safety checks, GIS identities and private backup/import work are unchanged. Real-phone cold/warm render timings and any permanent spatial/source accuracy claims still require physical tests.

---

# Live map source status separated from internal technical verification (2026-11-22)

The public-facing Android village picker no longer displays the private `mapStatus` stored in API metadata. That field and its matching Supabase value remain for internal source and Karam-overlay safeguards, with unchanged GIS code, RLS, and WMS validation. Directory availability is unknown until the live source is queried. The Android map UI distinguishes usable live imagery, missing/unusable source imagery, and transient source errors; source notices avoid the potentially misleading term "verified". After delivering the live Android features, return to emergency imports and deeper review. Existing import data and safety controls remain intact.

---

# Source-safe bilingual village directory (2026-11-22)

The public read-only `village_directory` contains three generated, stored
fields: `name_display`, `english_auto`, and `english_key`. They are
automatically derived from `name_raw` for all existing rows and source
importer updates. `villages.name_raw`, `village_directory.name_raw` and
GIS codes are never changed. Numeric map-section suffixes are retained.

The invoker `search_village_directory` RPC now matches original Punjabi
names, village/GIS code and automatically transliterated Latin names. A
secondary optional-a consonant search key handles common differences in
Romanization. Search remains a bounded 20 results for 2–80 characters.
The API presents clean Punjabi display names with approximate English search
spellings; separately human-reviewed aliases are preferred in search results.
This does not change independently verified live map status, ownership
results or private backup access. The generated names do not certify a
government-approved English spelling.

# Punjab-wide on-demand live map previews (2026-11-22)

Khasra does not need to prevalidate all 13,092 Punjab BhuNaksha village entries
before they can be **tried** by a farmer. When a selected UUID is not already
published/verified, `GET /api/villages/map` fetches only the directory-listed
GIS identity, then the source `getVVVVExtentGeoref` geographic bounds and a
fixed, bounded WMS sample. Identity, plausible Punjab bounds and raster
drawing pixels are checked; the response offers an **on-demand,
unverified source preview** or a truthful unavailable result. No DB
publication flag changes. `village-tiles` accepts only known UUIDs,
validates live geographical bounds before fixed WMS tiles, and continues
to prevent unauthorized original Karam overlays. Live parcel adapters use
the same source-map validation before requesting plot records.

Limits: 12-second source timeouts, 2 MB PNG limit, in-instance 5-minute
bounded extent/drawing cache (not cross-instance durable), existing
Netlify per-IP rate limits. This is a useful functional trial rather than
a proven network capacity solution; source right-to-use and requests per
user must be reviewed before high-volume rollout. Do not conflate WMS
pixel checks with manual cadastral verification, source/GPS accuracy,
or legal ownership.

# District-first Bhunaksha directory browsing (2026-11-22)

`GET /api/villages/browse` without a district returns all source districts. With `district=08`, it immediately returns district villages (first page of 50), full result count and tehsil choices; `tehsil=089` optionally narrows results, and `page=0..100` fetches subsequent pages. The backend reads the restricted `public.village_directory` projection, sorted deterministically by source name and UUID, and keeps all distinct Bhunaksha GIS-path entries even where village codes repeat. No Supabase schema changes or extra Bhunaksha requests. The Android picker defaults to district browsing and offers a horizontal optional tehsil filter. This is a directory display change, not a claim that all village maps are rendered or identities reconciled against a different dataset.

# Public statewide village directory (2026-11-21)

The separately populated `public.village_directory` is a public, read-only copy of **administrative fields only** from all imported villages, synchronized by an internal trigger. The existing `public.villages` table and its publication-based RLS remain unchanged: clients cannot read unpublished raw records, source evidence, bounds or private parcels. A new invoker `search_village_directory` RPC serves 20 bounded name/GIS-code matches, `browse_village_directory` serves district/tehsil lists, and `GET /api/villages/map` returns `available:false` for imported villages without an approved map. Existing published sample lookups continue to provide the separately reviewed English aliases. Unverified directory entries are NEVER eligible for WMS tiles or live parcel lookup. No new Bhunaksha bulk requests, source publication or backup access are enabled by this change.

# Live-first Android API architecture (approved 2026-11-21)

The native Android app is the current delivery priority. Normal operation uses the **public Punjab BhuNaksha live service** through constrained Kisaan Netlify routes. The separately imported Supabase parcel/owner tables are the **backup**, not the regular live parcel read path.

- `GET /api/punjab/village-tiles`: selected village UUID resolves to a published/verified GIS code; WMS 1.1.1 EPSG:4326 tiles render the cadastral map.
- `GET /api/punjab/parcel-at`: a bounded geographic map tap is converted to sampled source UTM Zone 43N XY, sent as `getPlotAtXY`, then resolved through `getPlotInfo`. No source URL or arbitrary GIS code is accepted from Android.
- `GET /api/punjab/parcel-search`: matches exact source khasra labels through `getMapPlots`. Multiple feature IDs are retained as separate matches, including duplicate labels.
- `GET /api/punjab/parcel-detail`: uses the exact village, source plot ID and khasra label to request `getPlotInfo`; validates all three before returning typed fields, filtered owner blocks and raw source area strings. Raw HTML, WKT and unrelated source properties are not exposed in responses.
- `GET /api/punjab/parcel-highlight`: restricted original WMS `PLOT_LIST` overlay for the selected plot and map tile, without caller-supplied layer or host configuration.

These endpoints rate-limit callers, verify published village map bounds, allow only the fixed government origin and use source timeouts and validation. They do not grant client access to raw private Supabase parcels or save public parcel data. The current Android screens are Home, Village, Map, Khasra Search, Parcel Details, and a truthful Owner Search placeholder. Current verified village selection remains small; completing statewide eligibility requires source geographic rendering validation.

The existing emergency database GeoJSON function is **not** part of normal reads and remains closed to public use pending source republication terms. No iOS-specific work is in this phase.

# Architecture context

## Preserved web implementation (Milestone 0)

The web client is React + TypeScript + Vite with OpenLayers. Netlify serves the site and its functions. GitHub is source control. The M0 viewer does not access the M2B database. No application authentication is implemented.

`src/main.tsx` constructs an OpenLayers `ImageWMS` layer against Kisaan's `/api/punjab/wms` route. OpenLayers requests a fresh image for the current view when users pan or zoom. `src/punjab/config.ts` contains the one-village extent and WMS parameters. `netlify/functions/punjab-wms.ts` is a constrained adapter: it fixes the Punjab host and village/layer settings, accepts only bounded `BBOX`, `WIDTH`, and `HEIGHT` variations, and checks the upstream PNG response. The browser does not call Punjab directly.

The supplied native cadastral coordinates are deliberately used in an OpenLayers view whose WMS requests are labelled EPSG:3857, matching the confirmed Punjab behavior. This is a compatibility choice for the proof, not a validation that the coordinates are geographic Web Mercator. Do not silently transform them or add an unrelated basemap.

## Direction for later milestones

Punjab WMS and REST integrations must remain behind a Kisaan-controlled adapter/API. The adapter owns upstream URLs, protocol details, validation, error handling, and any future normalization. Expose stable Kisaan concepts such as villages and parcels to clients once their contracts are designed. Keep backend, GIS, and business rules independent of web-only state and OpenLayers APIs so web, Android, and iOS can use the same domain behavior. The exact backend structure and deployment technology beyond today's Netlify function are not decided.

The approved M2B decision below selects registry storage. Future parcel, GPS and ownership scope remains undecided and separately gated.

## M2A prototype boundary

The separate `mobile/` Expo/React Native app uses MapLibre's native raster map to request XYZ tiles from fixed `/api/punjab/mobile-tiles`. That Netlify function converts bounded XYZ coordinates to the observed Punjab WMS 1.1.1 geographic BBOX and fixes all upstream options for the M0 village. See [M2A validation](research/M2A-NATIVE-MAP-VALIDATION.md). This prototype does not change the M0 web function, native-coordinate WMS behavior, database decision, or later registry/parcel scope.

## M2B shared registry and selected-village maps

The approved storage is Supabase Postgres in dedicated Khasra project `vyszgrzpkdjrdmhizqyr`. `supabase/migrations` defines villages, aliases, constraints, indexes, invoker RPCs, explicit SELECT grants and publication-based RLS. The idempotent `supabase/seed.sql` preserves generated UUIDs on reapplication. No PostGIS, parcel/ownership storage or app authentication is introduced. Raw source names, native/unverified coordinates, exact source evidence and geographic-rendering evidence remain separate.

`shared/villages.ts` defines portable API contracts. `netlify/lib/registry.ts` uses pinned `@supabase/supabase-js` with a server-configured publishable key, no session persistence and bounded requests. Clients receive names, hierarchy, availability and internal tile paths, without upstream GIS configuration or credentials.

| API | Contract |
| --- | --- |
| `GET /api/villages?q=...` | 2–80 character search, Unicode normalization, literal prefix/substring aliases and codes, deterministic rank/order, maximum 20 results |
| `GET /api/villages/browse[?district=08[&tehsil=089]]` | Seeded district/tehsil groups (cap 100) or villages (cap 20); coverage notice |
| `GET /api/villages/map?village=<uuid>` | Selected village, verification status, attribution/notice, geographic bounds and tile path when eligible |
| `GET /api/punjab/village-tiles?village=<uuid>&z=...&x=...&y=...` | Resolve published UUID through RLS; require raster verification and approved bounds; fixed WMS 1.1.1 EPSG:4326; zoom 12–19 and intersecting XYZ only |

All endpoints reject unknown/duplicate keys and non-GET methods. Database RPCs bind input arguments and bound result counts. Netlify platform rules cap directory/metadata requests at 90/minute per IP/domain and tiles at 360/minute; production enforcement must be confirmed in deploy logs. There is no claim of a durable in-process limiter or rate enforcement in local development. Substring search deliberately scans the small registry; prefix and hierarchy indexes exist for growth, without a premature search service.

`mobile/VillagePicker.tsx` implements debounced search, seeded browse, context disambiguation and retry states. `mobile/App.tsx` cancels stale selection requests, fetches map metadata, gates loading with a live center tile and remounts the native raster source/camera by UUID and retry attempt. Unverified selections show a clear message. Metro explicitly watches `shared/`. M0 and the legacy M2A fixed tile functions remain unchanged. Netlify uses esbuild; root pnpm uses a hoisted dependency layout to avoid Netlify Dev's Windows symlink permission failure.

See [M2B validation](research/M2B-REGISTRY-VALIDATION.md) for database application/history, local/hosted checks and pending native interaction checks. Do not equate raster verification with GPS or survey accuracy.

## Deployed statewide parcel import foundation (2026-11-01)

The project owner explicitly approved continuous parcel importing. Dedicated Khasra Supabase now contains `parcel_import_control`, `parcel_village_queue`, `parcel_import_inventory`, `parcels`, and `parcel_ownership_entries`, with private RLS, source-ID uniqueness, PostGIS geometry materialization and reconciliation. A five-minute Edge Function worker acquires a single-flight lease, imports only villages with `bhunaksha_import_nodes.depth=5,status='done'` matching their exact GIS code, and advances after source-feature reconciliation. No client calls Punjab directly, and no public parcel/owner API was added. See [workflow and limits](research/STATEWIDE-PARCEL-IMPORT.md).

## Bounded original measurement overlays (2026-11-20)

The mobile selected-village metadata optionally exposes a **Kisaan-owned** `measurementTilePath`, only for separately pixel-verified and already published raster villages. The controlled tile adapter pins BhuNaksha `OVERLAY_LAYER`/`LENGTH_KRM` ID on the server and uses the same WMS 1.1.1 EPSG:4326 BBOX and tile size as the base cadastral tile; a web M0 proxy uses its existing fixed native WMS configuration. Both reject unknown source parameters and never expose arbitrary WMS configuration to clients. Visual overlays are distinct from persisted `parcel_measurements` and legal/survey boundary measurements.

## Resilient live-first map fallback (2026-11-20)

The native and web clients first request the official Punjab BhuNaksha WMS tile. A missing/failed tile can trigger a **separate** Kisaan-controlled saved-map endpoint. Supabase's private `kisaan_emergency_map` RPC returns source-reconciled PostGIS polygons as geographic GeoJSON (mobile), or original native XY GeoJSON (the deliberately fixed M0 web view). Client-side map code renders these independently of BhuNaksha; it never invents original LENGTH_KRM labels. GeoJSON metadata includes source checked-at range, not a claim of current official accuracy.

The Netlify endpoint has a strict one-village allowlist, bounded payload and limits, and only contacts Supabase with a **server-only** service key. It must remain fail-closed unless `KISAAN_BACKUP_PUBLISH_APPROVED=true` is deliberately configured after the actual Punjab source-data rights have been reviewed. `service_role` RPC execute rights only; no direct anonymous access to private parcels or owner tables is granted. This is a limited standby capability, not yet a public failover service.

## District-contained, reconciled backup-only importer handoff (2026-11-21)

The importer keeps **Gurdaspur** as the single active district and leaves the full-core `district_core_import_plan.advance_enabled=false` and existing `parcel_import_control.auto_advance=false` safeguards unchanged. A separate private, no-public-grants `village_emergency_backup_audit` represents only source-inventory-reconciled parcel shapes, area and available ownership. It explicitly flags that original LENGTH_KRM annotations are not independently saved. The guarded SQL `kisaan_backup_advance_one_gurdaspur_village()` can advance to **one** eligible empty Gurdaspur candidate only after the current village is fully counted, all owner source-empty responses are classified, all source errors are zero and the worker is paused/unleased. The same one-minute parcel Cron dispatches bounded upstream batch work when the control is active, or guarded private backup handoff when paused in review. The change cannot claim complete original numeric Karam measurements, publish backup data, or switch districts.

