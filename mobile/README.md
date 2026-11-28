## Live-camera detail coverage and village minimum zoom (2026-11-28)

The Android map no longer keeps a `detailCovered` React flag from PR #30. Detail visibility is computed from the live camera on every render: the sharper PNG must have finished a native frame, must have been built for the current zoom, and its geographic extent must still contain the whole camera window. A finger gesture immediately shows the permanent village overview, and coverage is re-checked against the live camera right before a newly downloaded image is revealed. This removes the partial-raster-on-cream-background failure without touching the camera, parcel lookup, saved maps or Karam extents.

`Camera.minZoom` now comes from `fitZoomForBounds` in `shared/map-image.ts`, which keeps the village at 60% of the device width. It uses MapLibre's 512 px tile scale: the Android device trace proves it (a 392.73 dp map area at MapLibre zoom 12.65 spans 0.04296 degrees only with 512), and the emulator's whole-village fit is 12.194. For Uggi-1 the 60% target needs 11.71 on a 412 dp phone, so the existing 12 floor applies and the village still fills about 73% of the width. The floor is recomputed when the map area or orientation changes and never sends a camera command. The first draft used 256 px tiles, which put the floor at 12.65 - above the fit - and clamped the camera, clipping the village on both sides; the CI evidence caught that and the tile size was corrected. The web viewer keeps its existing `minZoom` of 12 because that clamp is outside this fix.

Test builds now trace `coverage`, `detail_shown`/`detail_hidden`, the detail window, the camera bounds, the map viewport and the village minimum zoom. `scripts/verify-android-zoom-trace.mjs` rejects any frame that shows the sharper raster outside the live camera bounds and any gesture that ends below the village minimum zoom. `scripts/verify-android-map-coverage.mjs` measures the rendered raster footprint in every settled screenshot and fails when it drops below 45% of the map width, 35% of its height or 30% of its area, which is the postage-stamp/blank-canvas regression the phone video showed. The device run after the first CI attempt measured 0.57-1.00 of the map width and 0.84-1.00 of its height, so the thresholds sit well clear of a healthy map. Coverage is measured against the map area rather than MapLibre camera bounds because the reported bounds include camera padding and did not match the rendered scale on the emulator.

**Acceptance:** this was not run on a physical phone here. Repeat Uggi-1 pinch in/out, pan, Fit map, Karam off/on and parcel tap on an actual Android device before closing issue #31; `tsc`, Expo export and CI are not that test.

---

## OpenLayers test startup recovery (2026-11-24)

The owner reported no map rendered on the physical Android test. PR #37's existing Android gesture workflow was for the MapLibre baseline, not proof of the experimental OpenLayers path. The test WebView now has an explicitly sized container, lets its own loading/error page remain visible, waits for a nonzero map layout, waits for OpenLayers render completion after a base image load, and replays readiness on the native bridge handshake. A startup deadline reports the failed stage; initial HTTP failures are surfaced, not hidden behind an indefinite spinner. The browser smoke test serves a synthetic map through the actual built pilot page and verifies rendered dark pixels and bridge readiness using mobile-sized Chromium. This is not a real Android WebView or live Punjab visual parity test.

Require successful CI and hosted pilot deployment before another physical build. Confirm the actual pilot HTML and JavaScript load on the production site; HTTP 200 alone is not enough. Preserve the MapLibre baseline, no data/import changes. If the test build fails, record the new on-screen error; do not assert that rendering has been fixed until verified on the phone.

## Opt-in Android OpenLayers comparison (2026-11-24)

The owner reports boundary lines temporarily look highlighted/thickened on pan and pinch despite acceptable download speed. The test build uses OpenLayers ImageWMS with 1.5 viewport overscan, rather than manually switching whole-village and detail MapLibre images. It uses a dedicated first-party WebView page, the same controlled village-image endpoint (EPSG:4326, bounded image sizes), existing source Karam layer and source parcel-highlight tiles. The geographic display projection is EPSG:3857, not a claim of reproducing Punjab's native coordinate convention exactly.

Only an explicit Android build with EXPO_PUBLIC_KHASRA_OPENLAYERS_TEST=1 selects the test renderer. Normal builds still use MapLibre; existing native village selection, parcel REST lookup, details and search remain unchanged. The hosted page must be deployed before the test build can render it; it sends only bounded tap coordinates and readiness through a restricted native bridge, never ownership records. No direct device requests to Punjab, database changes, or backup publishing. Initial source failures offer Retry; detail refresh errors are not a claim of fallback parity. The existing native backup mode remains unchanged, but automatic emergency fallback in the OpenLayers pilot is not yet implemented.

Acceptance: compare physical Uggi-1 with official Bhunaksha, same phone/network. Check repeated pinch in/out and pan in all four directions, boundary thickness/flash, label duplication, Karam alignment and toggle, Fit, parcel tap/highlight, khasra search, details, slow/failed source and switching villages. Keep issue #31 open until real-device visuals pass. Do not permanently replace MapLibre until approved.

After the pilot HTML page is deployed to the production Khasra site, from the repository root on Windows use git fetch origin, switch to the test branch (or main after merge), then cd mobile, pnpm install --frozen-lockfile, set $env:EXPO_PUBLIC_KHASRA_OPENLAYERS_TEST='1', and pnpm exec expo run:android --variant release --device. USB debugging works. Remove-Item Env:EXPO_PUBLIC_KHASRA_OPENLAYERS_TEST then rebuild to return to MapLibre. Confirm the map footer says OpenLayers test. CI alone does not establish actual Android WebView gesture success.

## Single-download local WMS image handover (2026-11-23)

PR #34 speeds up original-source detail refresh while preserving PR #32 camera stability. A direct-URL-only ImageSource experiment could emit a fully-rendered-frame event before its remote PNG finished: the first Android emulator screenshot briefly showed a blank map. **That experiment was not accepted.**

The Android viewer now downloads the original WMS PNG **once** with Expo FileSystem into a bounded app-private temporary cache, then passes its `file://` URI and immutable geographic corners into MapLibre. The viewer keeps the whole-village overview until the complete local image has been attached/rendered; an early frame event receives a short local-decode safety delay before switching. On a new gesture the previous download is cancelled, and completed stale responses cannot override the current view. Up to eight temporary source images are retained; old files are discarded. No owner/parcel data or geometry is cached this way.

The source remains the live Punjab Bhunaksha WMS, and Karam requests use the original matching geographic extent when enabled. Failed/time-out downloads leave the previous overview available. The new build requires `expo-file-system ~57.0.7` already in Expo SDK 57's dependency graph. The server now resolves the directory before an unnecessary published-registry lookup for on-demand villages and includes bounded public `Server-Timing` values.

Test APKs record `image_requested` (download begins), `image_downloaded`, and `detail_native_rendered`. The new `imageRefresh.medianMs` measures *network download + local native render*, unlike the old ~5.6 s *post-prefetch* interval, so these values are not identical baselines. Physical Uggi-1 rapid pinch/pan, native screenshot pairs, Karam toggle, source outage and actual same-network official-site comparison are necessary before claiming final performance parity or closing issue #31.

---

## Automated physical Android zoom test (issue #31)

This uses **AndroidX UI Automator's real two-finger pinch gestures** on the Android phone connected to your Windows PC over Android Studio Wi-Fi debugging. The script does **not** require a USB cable, screen recording, root access or Expo Metro development server.

1. Switch the local Khasra repository to this PR branch with `git fetch origin` followed by `git switch fix/android-image-window-staging` (or `git switch -C test-zoom origin/fix/android-image-window-staging` on a disposable local test branch, after saving your work). Open a PowerShell terminal at the **repository root**.
2. Open Android Studio's Device Manager, pair the phone using **Pair Devices Using Wi-Fi**, and ensure **Wireless debugging** is enabled on the phone. Verify that the platform-tools `adb.exe devices` output shows one entry with the status `device`. Pairing in Android Studio is not always the same as an ADB session visible to the terminal.
3. Run `powershell -ExecutionPolicy Bypass -File .\scripts\test-android-zoom.ps1`. For multiple connected devices, pass `-Serial <adb-device-serial>`. This compiles a **release JS bundle with zoom tracing enabled only for the test**, builds a matching Android instrumentation APK, installs both while preserving app data, automatically navigates to Uggi-1, performs two-finger zoom in/out and pan, and saves evidence. Do not uninstall an existing phone app automatically if package signing differs.
4. After a successful build, repeating just the test without compiling is possible with `powershell -ExecutionPolicy Bypass -File .\scripts\test-android-zoom.ps1 -SkipBuild`.

**Evidence folder:** `android-gesture-evidence/` contains native test results, screenshots, camera zoom trace, and `report.json`. If anything fails, preserve the directory. The script reports **no pass** when it cannot inject real gestures or cannot read camera zoom events. It does not modify Khasra's GIS source, parcel data, backup importer, or ownership records.

**Acceptance:** A passing trace proves that the native Android camera changed in the requested direction and did not change by more than 0.4 zoom units after the gesture without further touch. It does *not* by itself prove all cadastral labels are visually correct. Review screenshots for no tiny/clipped map, no duplicate khasra/Karam labels, original measurements properly aligned, and Fit map navigation. Keep issue #31 open until both camera trace and visual checks pass.

---

## Android Uggi-1 image handover regression acceptance (2026-11-22)

After PR #30, the owner provided a 64-second phone video showing a small isolated image after zooming out, enlarged text then sudden redraw, and clipped coverage with Karam OFF. The viewer now retains the whole-village raster under a sharper georeferenced detail image; the two scales are never drawn at full opacity together. Every new physical gesture cancels outdated pending image updates, and detail only becomes active after a completed PNG preload, native full render and a viewport-coverage check. When a gesture moves outside detail coverage, immediately restore the full village image. The overview may temporarily appear soft while waiting for detail; no claim that source-rendered labels will retain a fixed typographic size while a raster is stretched.

**Acceptance:** On Android repeat rapid pinch in/out and pan for Uggi-1; confirm no partial/tiny image on empty background, no camera reset, no double labels at rest, source Karam labels align after toggle, Fit map works, parcel tap resolves. Test slow/unavailable WMS and returning to the map. Unit tests and export are *not* a substitute for this UI test. Issue #31 remains open until the device result is clean.

---

## Uggi-1 Android camera stability regression test (2026-11-22)

Pinch in/out without pressing Fit, then pan: the camera should stay where the fingers leave it without returning to the earlier zoom. The previous image may briefly scale as the new original Bhunaksha image is loaded, but the camera must not snap back. Turn on Karam and check each annotation appears once and aligns. Verify Fit map and parcel zoom remain working. Camera initialization is fixed to the first permanent Map child, and changing source images must not update it. If snap-back persists, capture native device logs instead of asserting success from CI.

---

## No-duplicate live cadastral and Karam map trial (2026-11-22)

For live maps Android now draws one georeferenced Punjab Bhunaksha WMS image for the visible camera area, instead of rendering many independently labelled WMS squares. Turn Karam off/on and zoom Uggi-1; every live Karam image uses the same extent and dimensions as the base image. On pan or zoom completion Android refreshes its map image; it does not fabricate labels or source dimensions. Original selection and ownership come from the normal live plot endpoint, not the image. Test fast pan/zoom, Fit map and selected parcel highlight before declaring fixed. A new viewport image can take longer to load than a small tile; check perceived speed on a physical phone. If the source itself prints duplicate numeric values inside one WMS image, report the exact example rather than deleting source text.

---

## Double-label visual regression check (2026-11-22)

Use Uggi-1 (GIS 0100702120429880) at the same zoom with Karam labels switched off, then on. After panning or zooming, let the tiles settle and verify there are no ghost copies of black khasra labels or red Karam numbers. Android raster layers now disable cross-fading, but original BhuNaksha values and any legitimate repeated dimensions remain intact. If two labels persist after tiles are still, collect a screenshot, note whether Karam was on/off, and investigate source WMS tile/text label placement before claiming it fixed.

---

## Automatic original Karam annotation detection (2026-11-22)

After a village's live cadastral map is visibly rendered, Android automatically checks the original Punjab Bhunaksha Karam raster for that *selected* village without delaying map opening. The existing 'Show Karam labels' control appears only when a meaningful source layer sample exists; no button is shown when the source raster is blank. Available Karam annotations are original source imagery, not computed or independently surveyed dimensions. Mobile tests should check the button appears after map loading for an additional source village, overlay toggles on/off, source labels align with cadastral parcel boundaries and remain readable at pinch zoom. Do not treat a missing button as proof that no legal Karam measurements exist.

---

## Sadhpur original Karam overlay (2026-11-22)

After opening Sadhpur (Amritsar, code 37507), the existing 'Show Karam labels' button now displays the original live Bhunaksha LENGTH_KRM annotation image. Nanoharni and Chuharpur also have source-supported Karam imagery. This is a live source-rendered overlay, not independent measured edge lengths or GPS survey data. Test button on/off, readable source numbers at different zooms, correct location against the cadastral map and existing parcel selection on a physical phone. Other villages remain unsupported until source checking; do not fake annotations.

---

# Faster live Android map loading

The Android map now renders directly via MapLibre after it receives bounded source-backed village metadata. The old extra center-tile download is removed: MapLibre requests each live raster tile just once. Keep the loading overlay until native map rendering completes; native map errors still show retry/fallback. A 30-second Netlify CDN cache applies only to successful public village metadata and does not cache parcel/owner data or WMS images. Measure cold and warm map loading on a physical Android phone before claiming a user-visible speedup.

---

# Live BhuNaksha map status guidance (2026-11-22)

Village selection checks the Punjab BhuNaksha live source for the requested village, whether or not it was previously sampled. The public village list never labels maps “verified” or “not verified”; those are internal operational fields. If the source returns no usable map, show “Live map unavailable”; transient errors offer Retry. Finish the full live Android experience before expanding backup imports or launching manual statewide review. Existing source safeguards, historical backups and legal notices are unchanged.

---

# Kisaan Android — live Punjab BhuNaksha farmer journey

The **first platform is Android**. This app's native MapLibre viewer consumes real BhuNaksha map tiles from the controlled Netlify server. The app includes Home → Select Village → Cadastral Map → Tap Parcel → Land Details/Ownership, plus exact Khasra Search. Parcel details are fetched **on demand from Punjab BhuNaksha**, not our backup table, and retain original raw source area/share units when unverified. Original Karam labels are a source-image toggle on separately verified village maps.

**Not finished:** live search of all land by owner name; verified statewide map coverage; original Karam numeric per-edge measurements; actual signed Android release; on-device tap/search/outage tests. Owner search is labelled as in development. No iOS build in this phase.

## Android testing — cloud API by default

When the Android development app starts on a real phone, it uses the deployed
`https://khasra.netlify.app` API, rather than the emulator-only `10.0.2.2`
address. **This requires the deployed Netlify API to be healthy.**
The Expo/Metro development server is still needed to deliver development JavaScript.

For optional local API testing, start Netlify Dev on the computer and set
`EXPO_PUBLIC_KISAAN_DEV_API_BASE_URL=http://<computer-private-LAN-IP>:8888`
in the **mobile** Expo shell before restarting Expo. The phone must reach the
computer over the same private Wi-Fi network. Local overrides remain
development-only and accept a restricted private IPv4 URL.

Check the cloud API on the computer first with:
`curl.exe -i "https://khasra.netlify.app/api/villages?q=Nanoharni"`.
A 503 means the cloud API is failing independently of the Android app.
Check the Khasra site's Netlify Functions runtime configuration
(`SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the Functions scope),
production context, latest deployment, and function logs. Do not embed
Supabase server keys in Android or commit them.

## Android emulator (optional local API)

1. Install dependencies in the repo root: `pnpm install`; create the root `.env` using the dedicated Khasra Supabase publishable key (server only).
2. Start Netlify dev backend from the root: `pnpm dev` (port 8888). Set `EXPO_PUBLIC_KISAAN_DEV_API_BASE_URL=http://10.0.2.2:8888` before starting Expo to use the emulator's local API; otherwise the app uses the deployed cloud API.
3. In another terminal: `cd mobile`, `pnpm install`, `pnpm android`. Expo Go is not supported by this native MapLibre dependency.
4. Browse the verified sample village **Nanoharni**, tap a parcel, open details, view available source ownership and try Khasra search. Turn on "Show Karam labels" to display the original source image. Watch the API functions' logs for upstream failures.
5. Check Home, Android hardware Back, district browse, map pinch/pan/fit, invalid khasra, blanks in ownership, Karam toggle and unavailable live source.

## Physical Android phone on the same Wi-Fi

If you want to use the deployed cloud backend, no local Netlify server is needed. Once its API passes the cloud test above, simply start Expo and use the installed development build.

For an **optional** local backend on your Windows PC, open its firewall to the development port and in the **mobile** shell set `EXPO_PUBLIC_KISAAN_DEV_API_BASE_URL=http://192.168.X.Y:8888` (replace with the PC's private LAN IP), then start the development build. This override is development-only; release builds always use the fixed `https://khasra.netlify.app` URL. The mobile app does not receive Supabase keys, and the local API should never be exposed on the public internet.

Run `pnpm exec tsc --noEmit` and `pnpm exec expo export --platform android --output-dir .expo-export-check` from `mobile/` before making any release claim. User-visible map source and original area units must remain conservative.

---

# Khasra Android village search and map prototype

This Expo/React Native project is separate from the preserved Vite web viewer. M2B adds Punjabi/romanized village search, district/tehsil browsing and selected-village MapLibre raster maps through Khasra's registry API and `/api/punjab/village-tiles`. Expo Go does not contain the native MapLibre module.

Configure the root `.env` from `.env.example` using the dedicated Khasra Supabase URL and publishable key. The key is used by Netlify functions only; the mobile app has no Supabase SDK or credentials. The current sample contains six villages and three geographically raster-verified maps. Search `ਨਾਨੋਹਾਰਨੀ` or the reviewed alias `Nanoharni`, `Muzaffar Pur`, or village codes. Nonverified villages remain searchable and show a clear availability message.

On Windows, install Android Studio with SDK, platform tools and an emulator. Set `ANDROID_HOME` and `ANDROID_SDK_ROOT` to the SDK, `JAVA_HOME` to Android Studio's JBR, and add `platform-tools` and JBR `bin` to `PATH`. Start an Android AVD. From the repository root run `pnpm dev` to serve the web/API at port 8888. Then in `mobile/` run `pnpm install` and `pnpm android`. The emulator reaches the local API at `10.0.2.2:8888`. Production builds use `https://khasra.netlify.app` after this branch's backend route reaches production.

Run `pnpm exec tsc --noEmit` and `pnpm exec expo export --platform android --output-dir .expo-export-check` from this directory. `metro.config.js` watches the shared API/domain contracts outside the Expo project. Search uses a 300 ms debounce and cancellable requests; village selection resets captions, retry state, camera bounds and native source identity. Fit, pan and pinch remain in the native renderer. No device GPS is requested.

See [M2B validation](../docs/research/M2B-REGISTRY-VALIDATION.md) for automated results and the outstanding emulator search/switch/pinch/fit/outage/rotation checklist. Bundle success is not a claim of manual device validation or spatial accuracy.

Run `pnpm exec tsc --noEmit` from `mobile/` for its TypeScript check. Android/iOS native projects are generated by Expo and intentionally ignored by Git. The map is a provisional geographic display; the coordinate readout is the map camera center, not verified GPS or legal cadastral positioning.
