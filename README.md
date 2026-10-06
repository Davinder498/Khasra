# Kisaan — Milestone 0

A single-village cadastral map viewer using React, TypeScript, Vite and OpenLayers, with a controlled Netlify WMS function. No database, authentication or secrets.

## Run

Use Node.js 22.12+ (tested with 24.17) and pnpm 11.28.5.

```sh
pnpm install
pnpm dev
```

Open http://localhost:8888. Netlify Dev runs both Vite and the function; opening Vite's port 5173 alone does not provide the API. No Netlify login is required for local development.

```sh
pnpm build      # TypeScript check and production bundle in dist/
pnpm test       # Proxy validation and upstream failure tests
pnpm typecheck # Standalone TypeScript check
```

## Architecture

- `src/punjab/config.ts`: isolated village extent and Punjab WMS parameters.
- `src/main.tsx`: OpenLayers ImageWMS, initial extent fit, automatic pan/zoom requests, loading/error state and retry.
- `netlify/functions/punjab-wms.ts`: GET `/api/punjab/wms`; only forwards to `https://gisbhunaksha.punjab.gov.in/WMS`. Fixed parameters cannot be overridden. Only BBOX, WIDTH and HEIGHT vary; unknown/duplicate parameters are rejected. Image dimensions are limited to 4096 per side. Redirects are disabled, requests time out after 20 seconds, and content type/PNG signature are checked. Errors return JSON with 400/405/502/504 statuses.
- `netlify.toml`: build and local development settings; the function declares its custom API route.

State `03`, GIS code `0808904533628011`, layer/style `VILLAGE_MAP`. The supplied native coordinates are intentionally passed unchanged through a view labelled EPSG:3857, reproducing Punjab's behavior. This is not a claim that the native coordinates are geographically correct Web Mercator. All cadastral lines and khasra numbers are supplied by Punjab's PNGs.

## Manual verification

1. Run `pnpm install`, then `pnpm dev`, and open http://localhost:8888.
2. Confirm the Kisaan header, zoom controls, complete village outline, cadastral lines and plot numbers appear after loading.
3. Open browser developer tools → Network; filter by `wms`. Confirm requests target `/api/punjab/wms`, return 200 with `image/png`, and contain the fixed village parameters. There must be no browser request directly to the Punjab host.
4. Click +/− and drag the map. After each settled interaction, confirm new requests with changed BBOX values and newly rendered details.
5. Use responsive device mode at 390 × 844, reload, then pan/zoom. Confirm the map fills the space below the header, controls remain usable and there is no horizontal page overflow. Repeat in landscape and desktop sizes.
6. Block `*/api/punjab/wms*` in developer tools and zoom. Confirm the error message and Retry button. Unblock requests and click Retry; confirm the map recovers.
7. Open `/api/punjab/wms?url=https://example.com` and confirm a 400 JSON error. A POST request should return 405.

## GitHub and Netlify

Work stays on `milestone-0-village-wms`. To publish, create/select the intended GitHub repository, add it as `origin`, and push this branch (not main). Import that repository into Netlify and select this branch for the milestone deployment, or use a pull request deploy preview. Netlify reads the build command, publish directory and functions directory from `netlify.toml`. No environment variables are required. GitHub remote and Netlify production deployment have not been created by this milestone.

The live service is external and can become unavailable; the page reports failures instead of drawing substitute map data. No village name was supplied, so the header uses a generic label. Geographic CRS correction and all search/parcel/GPS features are outside this milestone.

Verification on 2026-10-06: production build and all 18 tests passed. Desktop and 390 × 844 browser checks rendered the real map; pan/zoom issued new successful WMS requests. Both direct diagnostic and proxied requests returned 200 image/png. One image decoding warning occurred during viewport change/reload; the subsequent image loaded successfully. Netlify Dev also emitted an unrelated AI Gateway authorization warning from existing local account state, without blocking functions. pnpm reported a transitive Netlify CLI `unstorage`/`@netlify/blobs` peer warning. No lint configuration is included; TypeScript is checked by the build.

References: [OpenLayers ImageWMS](https://openlayers.org/en/latest/apidoc/module-ol_source_ImageWMS.html), [Netlify function routing](https://docs.netlify.com/build/functions/configuration/).
