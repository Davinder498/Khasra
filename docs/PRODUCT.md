## Village-first BhuNaksha owner search

Choose a village, or use the village already open on the map. Enter part of the owner's name, choose the full recorded family name, then see the matching parcels and recorded shares. Results use saved BhuNaksha records from villages with reconciled parcel inventories and ownership imports. Opening a parcel on the map fetches the live BhuNaksha record using the exact village, khasra, and plot ID. The results preserve separate entries and shares, even when khasra labels repeat. An unavailable village is labelled separately from a village with zero matching names.

## Find an owner within a parcel

On Android and web, open a parcel’s Ownership tab to search the full owner text supplied by live Punjab BhuNaksha. A name or part of a family name narrows the entries while preserving BhuNaksha’s matching full names and recorded shares, khewat numbers, field areas and land types. Separate entries stay separate. The Owner screen can open the currently selected parcel or help the user choose one.

The public BhuNaksha map viewer looks up ownership by parcel. Its village plot directory supplies plot IDs and khasra labels. Cross-parcel lookup by owner name requires a BhuNaksha lookup or source-authorized index that covers those parcels.

## My Fields

From Land details, save a parcel with an optional name in Punjabi or English. **My Fields** on Home shows saved parcels by name, village and khasra. Open a bookmark to fetch current BhuNaksha parcel details and highlight that plot on the village map. Remove a bookmark from the list.

Android stores bookmarks in the app’s private files. The web app stores them in the same browser profile and site. Each bookmark stores the village identity and display names, original plot ID, khasra and optional label. A BhuNaksha request still supplies the current details on reopening. The two platforms use the same bookmark behavior and keep separate local lists without an account.

## Web app for Android workflow review (2026-11-24)

The Netlify root app mirrors the Android home, village picker, cadastral map, khasra search, parcel details and ownership views, recent selections and owner-search status. Developers can compare those screens at desktop and phone widths with the same live Punjab BhuNaksha data. Both apps show original Karam imagery by default after the base map is visible, where the API finds it. Users can turn it off for the current session, including while switching villages. The existing Android pilot remains available at its dedicated path.

On web and Android, tapping a live parcel shows a centered loading card, then a centered result with the khasra number, source area and a prominent **View parcel details** button. Closing the card leaves the selected parcel highlighted on the map.

---

## Android map never shrinks to a postage stamp or a partial raster (2026-11-28)

After PR #30 the owner's Uggi-1 recording still showed the map jumping, shrinking and clipping. The cause was Android remembering a detail-image coverage flag: once set, the village overview was hidden and only a fragment of the sharper image could remain on the cream background.

The village now stays at least 60% of the phone width when zooming out; the pinch limit for each village comes from its own size on screen, so a small village and a large village both stay readable, and the map never jumps because that limit is not a camera movement. The sharper image is shown only while it still covers what the screen is showing; the permanent village overview returns as soon as a pinch starts, so no stretched numbers or blank cream areas are visible.

The Android gesture job now also measures the rendered raster in each settled screenshot against the village footprint and fails below 98% coverage, so a postage-stamp or clipped map can no longer pass on camera telemetry alone. Physical Uggi-1 acceptance for issue #31 is still required; CI cannot substitute for the phone test.

---

## Opt-in Android OpenLayers comparison (2026-11-24)

The owner reports boundary lines temporarily look highlighted/thickened on pan and pinch despite acceptable download speed. The test build uses OpenLayers ImageWMS with 1.5 viewport overscan, rather than manually switching whole-village and detail MapLibre images. It uses a dedicated first-party WebView page, the same controlled village-image endpoint (EPSG:4326, bounded image sizes), existing source Karam layer and source parcel-highlight tiles. The geographic display projection is EPSG:3857, not a claim of reproducing Punjab's native coordinate convention exactly.

Only an explicit Android build with EXPO_PUBLIC_KHASRA_OPENLAYERS_TEST=1 selects the test renderer. Normal builds still use MapLibre; existing native village selection, parcel REST lookup, details and search remain unchanged. The hosted page must be deployed before the test build can render it; it sends only bounded tap coordinates and readiness through a restricted native bridge, never ownership records. No direct device requests to Punjab, database changes, or backup publishing. Initial source failures offer Retry; detail refresh errors are not a claim of fallback parity. The existing native backup mode remains unchanged, but automatic emergency fallback in the OpenLayers pilot is not yet implemented.

Acceptance: compare physical Uggi-1 with official Bhunaksha, same phone/network. Check repeated pinch in/out and pan in all four directions, boundary thickness/flash, label duplication, Karam alignment and toggle, Fit, parcel tap/highlight, khasra search, details, slow/failed source and switching villages. Keep issue #31 open until real-device visuals pass. Do not permanently replace MapLibre until approved.

## Faster and safer Android cadastral image handover (2026-11-23)

Khasra now downloads each sharper live Punjab Bhunaksha image **once** to a temporary device cache and then displays that complete local image through MapLibre. This removes the previous serial remote prefetch plus second possible native network download and prevents the blank first frame observed during a direct-URL experiment. The village overview remains visible during network outages or slow government responses, and zoom position is still native and independent of image loading. The request delay after the gesture remains 180 ms rather than 300 ms.

Khasra/ Karam text stays government-drawn; all source GIS-identity, geographic restrictions, and image limits are preserved. Old temporary map image files are bounded/cleaned; ownership, parcel data and backups are unaffected. Test-only timings separate source download completion from local native rendering; no claim has been made that Khasra is faster than the government's own website until comparable real-device results exist. Issue #31 is still open for final field acceptance.

---

## Pending Android pinch zoom regression — source-image handover (2026-11-22)

The owner supplied a live Uggi-1 Android video showing zooming out to a tiny clipped WMS rectangle, large flickering parcel numbers, and delayed map coverage even after PR #30. This is user-facing failure of source-image coverage, not the owner misunderstanding the controls. The Android map now keeps a whole-village overview behind a temporarily staged, preloaded detail image and falls back to the overview as soon as the current detail ceases to cover the visible map. Stale detail requests cannot replace a newer zoom position. Karam and cadastral base use matching geographic image bounds and only one visible scale at a time. The labels remain original Punjab source text. Real two-finger Android gesture acceptance is mandatory; do not state resolved based only on TypeScript/Expo CI.

---

## Keep Android pinch zoom independent of source image refreshes (2026-11-22)

After PR #29 solved duplicated labels, the owner reported Uggi-1 pinch zoom appeared to return to the original zoom and only updated after a delay. This is an Android interaction regression, not bad source data.

The Camera is the first permanent map child and its initial view is stable/memoized. Updating the original Bhunaksha ImageSource is not allowed to remount/reinitialize the native camera. A new single source image is scheduled only after a completed physical gesture or deliberate Fit/parcel fit, debounced 180 ms and cancelled by the next gesture. Native pinch zoom scales the existing image immediately while fresh source text becomes clear when the image arrives. The single-image per-viewport design remains, avoiding duplicate khasra and Karam labels.

Device acceptance must confirm responsive pinch in and out, stationary camera position, the single original Karam labels and correct parcel selection. Server image requests still take time; code tests are not proof of instant full-resolution map refresh. There is no import or backup change.

---

## Correcting persistent duplicate parcel and Karam labels (2026-11-22)

Owner confirmed that labels remain doubled, sometimes four times, when the phone map is still, even after raster-fade-duration was disabled in PR #28. This proves cross-fade was not a complete fix. We must not delete source khasra labels or repeated legitimate Karam dimensions.

The live Android viewer now requests **one original Bhunaksha WMS image for the current visible geographic window**, rather than asking Punjab to separately label dozens of independent 256px XYZ squares. The image is geographically pinned in the existing MapLibre map, with an original Karam image requested for the identical extent/dimensions only when the user enables it. The app replaces the displayed image after an actual camera pan/zoom; small movements inside the padded source image avoid repeated requests. The selected parcel highlight remains a separate live source-layer without new labels. Saved emergency map behavior remains unchanged and unavailable for public unless permitted.

A new fixed-source `GET /api/punjab/village-image` route resolves the selected village UUID to its directory GIS identity, checks source geographic boundaries, permits only a small relevant viewport and 256–1024px bounded image, fixes Punjab WMS host/layer/projection/style and verifies the PNG and exact dimensions. No user-supplied source host/GIS/layers and no private DB parcel/owner exposure. Mobile image size is chosen to roughly match geographic Web Mercator aspect; base and original LENGTH_KRM use one extent to avoid misalignment.

**Limitations/acceptance:** this should eliminate duplicate labels originating from overlapping WMS tile render requests. A government source may itself draw genuinely repeated values; it must not be silently edited. Native viewport image changes and loading responsiveness require real-phone testing in Uggi-1 with Karam off and on; no blanket fix claim until then. Recheck pan/zoom, parcels and selected highlights. Avoid claiming Karam labels are surveyed numeric edge lengths.

---

## Android duplicate label report and first rendering correction (2026-11-22)

The owner reported apparent duplicate black khasra numbers and red original Karam numbers after enabling live original labels in Uggi-1. A controlled source-image comparison [GitHub run 45090299616](https://github.com/Davinder498/Khasra/actions/runs/45090299616) fetched the same Uggi-1 area from BhuNaksha as four 256-pixel XYZ WMS images and as one 512-pixel image, for each of VILLAGE_MAP and LENGTH_KRM overlay. The samples did not show systematic two copies of each annotation. Live source imagery and stored parcels were not altered.

MapLibre's raster paint defaults to a 300ms tile cross-fade, which can show two renderings of source-drawn text at different zooms and cause transient doubles. The Android map now uses `raster-fade-duration: 0` for cadastral image, Karam labels and selected-parcel highlight. This is a presentation-only change and does not discard repeated legitimate numeric edge values or merge duplicate khasra source records.

**Outstanding physical test:** verify Uggi-1 at the same pan/zoom with Karam off and on, including after zooming stops. If exact numbers still repeat after the map is stationary, this is not fully fixed; investigate WMS source-level tile labels and alternatives to tiled WMS (viewport-sized source images or metatiles) before claiming a duplicate-free map. Never silently delete source labels.

---

## On-demand original Karam coverage (2026-11-22)

The priority remains the complete live Android cadastral experience, with backup import expansion deferred. Instead of adding one province-wide hardcoded source-checked village at a time, Kisaan now checks a selected village's original Bhunaksha `LENGTH_KRM` WMS imagery *only after* the base cadastral map has fully rendered on Android. Existing Nanoharni, Chuharpur, and Sadhpur source-evidenced overlays appear immediately; other villages are dynamically probed. If source overlay contains usable drawn markings, the existing **Show Karam labels** toggle appears; if the source returns a valid but blank image, no toggle is shown. Temporary source failures are not silently treated as confirmed absence or allowed to affect the base map.

The lazy source check requests a single 256×256 whole-village image, requires exact directory GIS identity and plausible source-derived bounds, fixed Punjab WMS origin/layer/style/CRS, bounded valid PNG, transparency and nonblank source marks. Presence of ink **does not confirm that all labels are numeric Karam measurements**: user needs to inspect readability/position for representative villages; this does not certify boundaries or any surveyed numeric dimensions. Karam tiles use the same fixed XYZ geographic BBOX/CRS as the base map, preserving pixel-coordinate registration. There is no synthetic distance calculation. No importer migration or source-history/backup publication changes.

User-facing buttons remain the same and the ordinary map's response time must not include the optional overlay probe. Netlify caches capability results briefly (two minutes for present, 30 seconds for absent) and does not cache map imagery/ownership/parcel data. Source failures are not cached. Additional real-phone acceptance tests must confirm alignment and legibility across more villages before claiming province-wide measurement coverage.

---

## Original Karam markings for Sadhpur and Chuharpur (2026-11-22)

Sadhpur (Amritsar, original village code 37507, GIS 0201600602337507) displays live cadastral map and ownership but originally had no Karam toggle because LENGTH_KRM was hardcoded to Nanoharni. A direct controlled Bhunaksha source probe [GitHub run 45086783888](https://github.com/Davinder498/Khasra/actions/runs/45086783888) matched Sadhpur's exact GIS identity and returned original OVERLAY_LAYER PNG imagery with drawn pixels both for whole village and zoom-16. Nanoharni was a working reference. Chuharpur previously passed equivalent original-layer pixel checks.

The existing Android 'Show Karam labels' toggle is now available when a live map is loaded for the three source-evidenced identities: Nanoharni, Chuharpur and Sadhpur. The live source layer, GIS identity, bounds and WMS inputs remain locked down. This adds no extra work to primary map loading and does not use saved/backup imagery. The image overlay is not a database of exact numeric per-edge Karam distances and cannot independently certify land measurements.

The staged next step is source-safe on-demand Karam availability for other Punjab villages. Do not assume the whole province provides usable original labels; do not compute made-up Karam values from polygons. Finish live experience before backup-import expansion.

---

# Live-only farmer experience; import and deeper verification later (2026-11-22)

Owner decision: first **complete the Android live Punjab BhuNaksha experience for all imported village entries**. Every village can be searched/selected and its live map attempted on demand, with source-identity and safe raster/extent checks behind the server. The app should NOT display “verified”/“not verified” as a village map status, because farmers might infer government certification. The directory shows names, English transliteration, district, tehsil and source village code only; it cannot know live availability in advance. The map screen shows:

- A live map when Bhunaksha supplies usable data (provisional cadastral viewing only).
- **Live map unavailable** when the source provides no usable map for that village.
- A clear retryable error when the source is temporarily unreachable.
- If original Karam overlay imagery is not offered, explain that original Karam markings are unavailable, not “unverified”.

Internal technical map checks, source identity and safeguards remain in place but are not presented as official verification. After the live experience is complete, resume planned backup imports and data-quality reviews separately. Do not introduce new bulk import work in this live-app phase, and do not claim the private backup is available publicly.

---

# Source-safe Punjabi/English village names — approved 2026-11-22

The user approved preserving original Bhunaksha village identities while
displaying cleaner Punjabi names and offering automatically generated English
search spellings for all imported records. The directory strips decorative
leading/trailing dots/hyphens/spaces and a trailing literal `imported`
marker for display. Original source strings and GIS IDs remain intact.
Numbered sections (1, 2, etc.) and possible year suffixes (20-21) stay
visible; they may distinguish separate map sections or source metadata.

Generated Latin transliterations are approximate search aids, not official
English names. A phonetic search key tolerates optional written "a" vowels.
Human-reviewed English aliases take precedence over automatic spelling in the
village picker. District and tehsil are retained to distinguish similar names.
The importer's existing synchronized directory automatically generates fields
for future villages. Live source map access and private emergency backup do
not change.

# On-demand Punjab-wide live map previews — approved 2026-11-22

The user wants live Bhunaksha map and available parcel data for **any of the
13,092 imported Punjab village paths**, not only the 22 previously reviewed
maps. On selecting a village, Kisaan's server will fetch the *current*
BhuNaksha EPSG:4326 geographic extent and a fixed whole-village WMS raster
sample, validate the returned GIS identity, bounds, PNG format and plausible
cadastral pixels, and, when usable, offer the map as an explicitly **unverified
live preview**. It does not create a `raster_verified` DB record, claim that
all villages have maps, promise source uptime, or change original source
village names/codes. Khasra and owner details remain live source reads.

Use only already imported village UUIDs, fixed government host/layer, short
request timeouts and server-side throttling/caching; missing map response
is separate from network failure. Existing verified maps retain their
current experience; the private parcel backup stays inaccessible. Source
verification/operational load testing is still required for a full-scale
commercial launch.

# Bhunaksha district-first village browser — approved 2026-11-22

User-selected flow: **District → list all Bhunaksha village entries for that district → optional Tehsil filter → village**.
Use the existing Bhunaksha directory unchanged; do not substitute LGD, Census or a separate official revenue master, or collapse North/South source entries. Browsing must be paginated so it does not truncate districts with hundreds of villages. Farmers can still use statewide village-name search. The app defaults to district selection and hides Kanungo/Patwar complexity in the farmer-facing list while keeping these source fields and each original GIS identity in the database. Unverified cadastral maps remain labelled unavailable; do not enable them merely because the village appears in search.

# Statewide imported-village search — approved 2026-11-21

Khasra should search across the imported Punjab village directory rather than the six published map pilots. Search results are administrative records, **not** verified live cadastral coverage. The public directory is a minimal read-only projection, synchronized from private village data and deliberately excludes imported parcel ownership, raw source evidence and map bounds. The original `published` gate still guards live-map tiles, plot details and the public backup route; the backup remains disabled. Searching a nonverified village must show an honest unavailable-map state rather than invent an extent or draw a wrong map. Only independently verified, separately published village maps can render; expanding live map verification is a separate follow-up stage.

# Approved Android-first implementation decision — 2026-11-21

**Supersedes the historical "web first" and "ownership outside scope" paragraphs below.** Kisaan will be a native **Android-first** land-information app based on **live Punjab BhuNaksha** data for maps, khasra lookup, original Karam image annotations and available parcel ownership details. Build iOS only after the Android experience is ready. The importer and private Supabase database continue in parallel **only as emergency fallback** and a source-history copy; they must not silently replace live land information while Punjab is available.

Follow the approved green Kisaan mockups: Home, village/location selector, cadastral map, parcel selection, parcel detail tabs, exact khasra search, and eventually owner search/related parcels. The source supports on-demand plot discovery/details but no verified live **owner-name search across plots**, so the owner tab must clearly state that it is in development rather than present fake search results.

Source-original numerical Karam measurements are not available as structured data; show the verified original LENGTH_KRM map layer when it exists. Do not convert digital geometry into original Karam labels or assert survey-grade accuracy. Original area unit contract and owner share scope remain unverified; show original source values as-is with a clear notice. Android build and live on-device evidence are still pending; PR #17 is not merged/released.

# Product context

Kisaan is intended to help Punjab farmers find a village and explore its cadastral map. The primary experience is **village search → full cadastral village map → pan/zoom → parcels and khasra numbers**. The village map is the entry point; later parcel interactions should build on that context.

## Platforms

Web is the initial development and validation platform. Android and iOS are first-class intended production platforms. Product and technical decisions should support the same core village, map, and parcel experience across those clients. Mobile foundation follows once the shared backend/domain boundary is established.

## Current scope

The existing M0 web viewer proves that one real Punjab village's cadastral map can render through Kisaan's API. It remains a separate, hardcoded validation viewer.

Approved M2B adds bilingual village search, district/tehsil browsing and selected-village native raster maps to the M2A Android prototype. The Supabase registry contains six evidenced villages across three districts, including three with geographic raster verification, two with native extents only and one without a usable extent. This is explicitly a small sample, not statewide coverage. English/romanized aliases are human-reviewed search spellings, not official names; Punjabi-only entries remain searchable. See [MILESTONES.md](MILESTONES.md) and [M2B scope](M2B-IMPLEMENTATION-SCOPE.md).

Ownership information is outside the approved scope. Do not add it or bulk-download parcel data without explicit approval.

## Explicit parcel acquisition authorization (2026-11-01)

The project owner subsequently authorized continuous statewide parcel acquisition from the already imported village directory. This supersedes the original six-village / no-parcel restriction for **backend import operations only**. The mobile/web public UI, legal ownership accuracy, reuse permissions, and field-grade GPS alignment remain separately gated. [Statewide parcel importer design](research/STATEWIDE-PARCEL-IMPORT.md).

## District-first complete core-data acquisition decision (2026-11-18)

The project owner prioritizes **complete core parcel data, village by village, district by district**, rather than statewide polygon counts. Core: source plot ID and khasra label, original native/geographic polygons, source area and verified units, source original Karam measurements, and available ownership/revenue fields. PNIU and other metadata are enrichment. Missing source dimensions and owner responses must remain explicit gaps, never silently complete. **Active first production district: Gurdaspur**, reference village **Nanoharni** (688 source features). Muzaffar Pur/Jalandhar is historical research, not the active district. Owner source-empty is acceptable and separately distinguished from retrieval failure. The original LENGTH_KRM layer has been listed, but numeric per-edge retrieval is still unverified; do not claim original dimensional data is stored. A bounded fresh-village Chuharpur test has been activated: the existing parcel Cron runs once per minute **only within that village**, at up to 10 source details per invocation, with automatic next-village and next-district handoff disabled. It stops when its source inventory is processed or a hard data-quality error occurs. This is **not yet** the complete original Karam measurement importer. See [district-first core import](research/DISTRICT-FIRST-CORE-IMPORT.md).

## Original Karam annotation viewing pilot (2026-11-20)

The Chuharpur Gurdaspur source-feature import is reconciled: all 177 stored, owner available on 99 and source-empty on 78, with 16 blank khasra labels preserved by source ID. No numeric per-plot original measurements were extracted. A source-PNG pixel test proves the `LENGTH_KRM` image overlay renders for both Chuharpur and Nanoharni in native and geographic WMS. An optional source-image show/hide control is implemented on PR #17 for the published Nanoharni mobile map and fixed web proof, with no user-controlled source layers. App and numeric-source completeness are separate; original line labels must not be presented as verified survey dimensions. Worker control is stopped in review with auto-advance off.

## Emergency map backup decision (2026-11-20)

The imported Punjab village and parcel data has a second purpose: Kisaan's emergency backup when live BhuNaksha stops responding. The app should **prefer live BhuNaksha** and then use saved parcel polygons, khasra labels and their observed-at dates if an independently drawable backup is legally and operationally enabled. The first pilot supports a private 688-feature GeoJSON map for Nanoharni. Its user-facing route is disabled until source republication rights and secure Netlify credentials are approved. It does not back up original LENGTH_KRM raster labels or permit public owner-data disclosure. See [district-first core import](research/DISTRICT-FIRST-CORE-IMPORT.md).

## Android-first live source and emergency map behavior (2026-11-21)

- Android uses the Kisaan-controlled live Punjab BhuNaksha map and parcel services first. Only **six** villages are currently published to the app, and only **three** have a verified live map. The private backup directory and parcel collection must not be presented as public live map coverage.
- If live map rendering fails, an **explicitly approved** saved GeoJSON village map may be shown, with visible source-check dates and a stale-data warning. Tap selection in saved mode uses saved polygon geometry locally and displays **only** recorded khasra label and saved map area. It never shows saved owner names, shares, or original Karam labels.
- Public emergency map use is disabled until the source-data republication permissions are confirmed and deployment credentials are configured; the interface must not silently claim otherwise. No field boundary, area unit, or ownership share is legally verified by the app.
- The next Android release gates are broader per-village raster verification, live parcel selection testing on a physical Android device, an approved saved-mode outage simulation, and confirmation of source terms. The iOS build follows Android acceptance, reusing shared APIs.

## Backup continuity boundary (2026-11-21)

The user approved live-first Android and continued **emergency backup** importing in parallel. A district-restricted, inventory-reconciled handoff may progress to the next Gurdaspur village without wrongly waiting for structured Karam numbers that BhuNaksha does not expose. Each checkpoint clearly records **original Karam not independently backed up**, and publication remains off. This is **not** the same as certifying the whole village as survey-accurate or legally current. A source failed/uncertain village must halt rather than silently skip.

