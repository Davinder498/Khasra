# M2A — Native map and geographic WMS validation

Observed 2026-10-08–09. Scope: one M0 village, Android prototype, fixed Khasra adapter, no parcel/ownership/search/GPS functionality. The existing web viewer and its EPSG:3857-labelled native-coordinate WMS path are untouched.

## Preflight

M1.2 was merged into `main` by [PR #3](https://github.com/Davinder498/Khasra/pull/3), merge commit `0ad69e2`. GitHub's default branch was changed from `milestone-0-village-wms` to `main` through its repository API and verified. Netlify site `khasra` had likewise still been set to deploy `milestone-0-village-wms`; its production branch and allowed branch were changed to `main` and read back. The currently **published** Netlify deploy was still older M0 commit `f9bb36b` at the time of this check. This milestone does not manually publish a production deploy; Android development uses local Netlify Dev, and release clients will need the tile route deployed to `main` before use.

## Geographic WMS experiment

Punjab `georef_gmaps.js` uses OpenLayers `EPSG:4326`, WMS `VERSION=1.1.1`, `SRS=EPSG:4326`, and `VILLAGE_MAP`. We independently requested M0 village `0808904533628011` bounds via `POST /rest/MapInfo/getVVVVExtentGeoref` with `state=03&giscode=0808904533628011&srs=4326`. It returned longitude/latitude-looking extent `[75.17184189347017,31.956417233638447,75.18793049251077,31.97068918680263]` with `scaleFactor:1` and matching `gisCode`.

Controlled 800×800 `GET /WMS` requests fixed `SERVICE=WMS`, `REQUEST=GetMap`, `FORMAT=image/png`, `TRANSPARENT=true`, `LAYERS=VILLAGE_MAP`, `STYLES=VILLAGE_MAP`, `state=03`, `gis_code=0808904533628011`, and changed only version/CRS/BBOX:

| Version and projection argument | BBOX order/value | HTTP result | Inspected PNG pixels |
| --- | --- | --- | --- |
| `VERSION=1.1.1&SRS=EPSG:4326` | `75.17184189347017,31.956417233638447,75.18793049251077,31.97068918680263` (west,south,east,north) | 200 PNG, 34,822 bytes | 451,606 nontransparent pixels, cadastral colors present |
| `VERSION=1.3.0&CRS=EPSG:4326` | `31.956417233638447,75.17184189347017,31.97068918680263,75.18793049251077` (lat,lon axis) | 200 PNG, 2,561 bytes | Fully transparent |
| `VERSION=1.3.0&CRS=EPSG:4326` | Same longitude-latitude order as row 1 | 200 PNG, 2,561 bytes | Fully transparent |

Therefore the **observed working contract** is WMS 1.1.1 with `SRS=EPSG:4326` and longitude-latitude BBOX. A generic WMS 1.3 axis-order implementation would fail silently here. This validates upstream geographic rendering only; it does not establish survey-grade alignment to imagery or GPS. At a single test XYZ tile, `z=16&x=46454&y=26621`, the new local adapter returned HTTP 200 PNG, 4,913 bytes, 64,898 nontransparent pixels out of 65,536. The adapter maps Web Mercator XYZ tile edges to longitude-latitude bounds and requests Punjab WMS 1.1.1. The adapter makes no quantitative positional-accuracy claim for this geographic-to-Web-Mercator raster display.

## Renderer and backend decision

MapLibre React Native v11 was selected because it has native Android/iOS map rendering and accepts an XYZ raster tile source, so it can pan/pinch and display live WMS-derived tiles without a WebView or static screenshot. Its Expo config plugin requires a development build rather than Expo Go. Expo Maps was not selected for this prototype because the confirmed path is a custom raster source, for which MapLibre exposes a direct native tile contract. This is a compatibility choice for the bounded prototype, not a final multi-village rendering decision.

`/api/punjab/mobile-tiles?z=...&x=...&y=...` is a fixed-village Netlify function. It accepts exactly three decimal XYZ values with zoom `12..19`, rejects tiles outside the M0 geographic extent, and fixes the upstream origin, state, GIS code, layer, WMS version, SRS, size and image format. It checks upstream PNG type and signature. Neither mobile nor web can pass arbitrary upstream URLs, GIS codes, layer IDs or WMS parameters. The existing `/api/punjab/wms` function remains unchanged. The mobile build uses a fixed local API origin `http://10.0.2.2:8888` in development and fixed `https://khasra.netlify.app` in release; no runtime URL picker is exposed.

MapLibre displays the source raster in its own geographic/Web Mercator camera. The displayed coordinate readout is the camera center longitude/latitude from that map view, with an explicit accuracy caveat. It is not a source native cadastral coordinate, device GPS reading, parcel coordinate, or surveyed position. Map fit returns to the one village extent. A fixed center-tile request gates initial loading and provides a retry state if the adapter or upstream fails. Map render failure also exposes retry. Future production work may need richer per-tile error telemetry and loading state if failures occur after initial success.

## Android development setup and validation

Install Android Studio, its SDK/platform tools, an Android emulator image, and a JDK compatible with the Expo/Gradle version. On the test Windows host, Android SDK was `C:\Users\davin\AppData\Local\Android\Sdk`, Android Studio's JBR was `C:\Program Files\Android\Android Studio\jbr`, and the AVD was `Pixel_7_API_36`. Set `ANDROID_HOME`/`ANDROID_SDK_ROOT` to the SDK and `JAVA_HOME` to JBR; put their `platform-tools`/`bin` directories on `PATH` for the shell. From the repository root run `pnpm install` and `pnpm dev` for the web/API. In another shell run `cd mobile`, `pnpm install`, then `pnpm android` to prebuild and install the native debug app. Start the AVD first. Expo Go cannot load this native module. The generated `mobile/android` and `mobile/ios` directories are ignored; the Expo config plugin regenerates them.

The web suite and production build are run from the repository root. Mobile TypeScript uses `cd mobile; pnpm exec tsc --noEmit`. On this host, starting Metro with `pnpm exec expo start --dev-client --host lan` and forwarding emulator port 8081 with `adb reverse tcp:8081 tcp:8081` resolved an initial localhost/IPv6 connection failure.

## Remaining limits

- Geographic WMS imagery is visibly present in controlled PNG tests; true alignment with GPS, satellite imagery or other villages is unverified.
- The prototype is intentionally hardcoded to one village. Its tile adapter does not establish a village registry or parcel API.
- The older Netlify published deploy remains live until the configured `main` production flow publishes a newer build. A release mobile build needs the tile route on that site.
- Permissions, data reuse terms, coordinate reference accuracy, long-term source performance and native iOS behavior need later validation.

## Native emulator result

`pnpm exec expo run:android --no-bundler` completed successfully on the Pixel 7 API 36 emulator (326 Gradle tasks, about 33 minutes), installed the native APK, and launched the development client. The app rendered the live M0 cadastral village through local Netlify Dev: parcel lines, numbers and village shape were visible in the native MapLibre view. A direct sample adapter tile (`z=16&x=46454&y=26621`) contained 64,898 nontransparent pixels; HTTP status alone was not used as the image check. A swipe displaced the rendered map and changed the camera-center readout from `31.96355° N, 75.17989° E` to `31.96565° N, 75.17676° E`. The fit control, zoom gestures and retry affordance are implemented in the native view; automated ADB input confirmed pan but does not constitute a reliable two-finger pinch or outage/recovery test. Those interaction cases still need manual device validation before a production release. Native iOS was not built in this Android milestone.


Android emulator capture: [native live map](assets/m2a/android-live-map.png).

