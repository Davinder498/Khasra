# Architecture context

## Current implementation (Milestone 0)

The web client is React + TypeScript + Vite with OpenLayers. Netlify serves the site and its function. GitHub is source control. No database or authentication is present; the database choice is intentionally undecided.

`src/main.tsx` constructs an OpenLayers `ImageWMS` layer against Kisaan's `/api/punjab/wms` route. OpenLayers requests a fresh image for the current view when users pan or zoom. `src/punjab/config.ts` contains the one-village extent and WMS parameters. `netlify/functions/punjab-wms.ts` is a constrained adapter: it fixes the Punjab host and village/layer settings, accepts only bounded `BBOX`, `WIDTH`, and `HEIGHT` variations, and checks the upstream PNG response. The browser does not call Punjab directly.

The supplied native cadastral coordinates are deliberately used in an OpenLayers view whose WMS requests are labelled EPSG:3857, matching the confirmed Punjab behavior. This is a compatibility choice for the proof, not a validation that the coordinates are geographic Web Mercator. Do not silently transform them or add an unrelated basemap.

## Direction for later milestones

Punjab WMS and REST integrations must remain behind a Kisaan-controlled adapter/API. The adapter owns upstream URLs, protocol details, validation, error handling, and any future normalization. Expose stable Kisaan concepts such as villages and parcels to clients once their contracts are designed. Keep backend, GIS, and business rules independent of web-only state and OpenLayers APIs so web, Android, and iOS can use the same domain behavior. The exact backend structure and deployment technology beyond today's Netlify function are not decided.

Do not select a database as part of architecture documentation. Milestone 2 is where registry/backend needs should inform that decision. Mobile foundation follows the shared backend/domain boundary.

## M2A prototype boundary

The separate `mobile/` Expo/React Native app uses MapLibre's native raster map to request XYZ tiles from fixed `/api/punjab/mobile-tiles`. That Netlify function converts bounded XYZ coordinates to the observed Punjab WMS 1.1.1 geographic BBOX and fixes all upstream options for the M0 village. See [M2A validation](research/M2A-NATIVE-MAP-VALIDATION.md). This prototype does not change the M0 web function, native-coordinate WMS behavior, database decision, or later registry/parcel scope.
