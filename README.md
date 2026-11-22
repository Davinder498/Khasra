# Kisaan — Android-first Punjab cadastral information

**Current approved direction (2026-11-21):** Build the **Android app first** from **live Punjab BhuNaksha** map and parcel services. iOS follows only after Android is tested. Our imported parcel database is a separate **emergency backup** when Punjab's website stops serving data, not the primary source for normal farmer searches.

The work on this branch adds Android home, village selector, cadastral map with original Karam overlay where verified, live map-tap parcel lookup, exact khasra search, parcel details and raw available ownership/share/khewat information. It also adds bounded Netlify adapters calling the live government REST service; clients never call the government domain directly. Owner-name search across plots remains a clearly labelled unimplemented screen: no verified live owner search index has been found.

**Status:** code is on PR #17, not production-released; the actual Android device still needs integration and gesture testing. Public saved-map fallback is off pending permissions. The Khasra Supabase importer is running a guarded Gurdaspur-only Rasulpur batch, up to ten source details per scheduled run, then stops for a source-data review. Do not infer that all 13,092 resolved village codes have verified live maps. See [Android delivery note](docs/research/ANDROID-LIVE-PARCEL-PHASE-1.md).

---

# Khasra — village maps and M2B registry

The preserved M0 web viewer uses React/OpenLayers and a controlled Netlify WMS function. The separate Expo/MapLibre native app now supports the approved M2B Supabase village registry, Punjabi/romanized search, district/tehsil browse and selection of verified live village maps. There is no application authentication, parcel selection, ownership or GPS feature.

M2B uses only six evidenced registry villages and two owner-reviewed search aliases. It is not a statewide directory. See [implementation scope](docs/M2B-IMPLEMENTATION-SCOPE.md) and [validation/deployment status](docs/research/M2B-REGISTRY-VALIDATION.md).

## Run

Use Node.js 22.12+ (tested with 24.17) and pnpm 11.28.5.

```sh
pnpm install
# For M2B APIs, copy .env.example to .env and fill in the dedicated
# Khasra project's publishable key. The M0 web viewer needs no env vars.
pnpm dev
```

Open http://localhost:8888. Netlify Dev runs both Vite and the function; opening Vite's port 5173 alone does not provide the API. No Netlify login is required for local development.

```sh
pnpm build      # TypeScript check and production bundle in dist/
pnpm test       # Proxy validation and upstream failure tests
pnpm typecheck # Standalone TypeScript check
```

`pnpm test` includes real Postgres semantics via pinned PGlite: clean migration application, repeated seed, Unicode/alias search, duplicate-name fixtures, publication RLS, grants and actual public write rejection. It requires neither Docker nor hosted database credentials. `supabase/tests/registry-rls.sql` is the corresponding rollback-only hosted regression. The root `nodeLinker: hoisted` setting avoids Netlify Dev dependency-symlink failures on Windows. Supabase packages and CLI are pinned.

For the mobile app, follow [mobile/README.md](mobile/README.md). Metro watches the portable API contracts in `shared/`; TypeScript checking alone is insufficient to validate an Expo bundle.

## M2B API and database

All mobile requests go to Khasra's API; the Supabase publishable key stays in Netlify's server environment (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`). No service-role key is needed. Use only dedicated project `vyszgrzpkdjrdmhizqyr`, never a BusSafe project. RLS and explicit grants expose published registry entries and aliases as read-only.

- `/api/villages?q=Nanoharni` — bounded bilingual/name/code search.
- `/api/villages/browse` → `?district=08` → `?district=08&tehsil=089` — seeded browsing.
- `/api/villages/map?village=<internal UUID>` — status, attribution and eligible map bounds/tile path.
- `/api/punjab/village-tiles?village=<internal UUID>&z=16&x=...&y=...` — verified, geographically bounded village tiles through the controlled adapter.

The migration is in `supabase/migrations`, and the six-row, idempotent seed is `supabase/seed.sql`. `node scripts/build-m2b-seed.mjs` rebuilds the seed from checked-in evidence without network access. See the validation report before using migration tooling on the already-initialized hosted database: its dashboard-applied schema needs migration-history reconciliation first.

With `pnpm dev` running and the server environment configured, `node scripts/verify-m2b-api.mjs` performs a small sequential live integration check and records evidence. `node scripts/verify-m2b-source.mjs` makes exactly four sequential Punjab requests to re-check the two explicitly listed additional villages; it requires subsequent visual review before verified seed generation. Neither script enumerates parcels or the statewide directory.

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

GitHub source is `Davinder498/Khasra`; the Netlify site is `khasra` with production branch `main`. M2B work stays on `milestone-2b-village-registry-search` and is submitted through a PR; do not merge automatically. Netlify reads build/functions settings from `netlify.toml`. M2B preview/release functions need the dedicated project's URL and publishable key in server environment scopes. The web M0 route still needs no environment configuration.

The live service is external and can become unavailable; the page reports failures instead of drawing substitute map data. The preserved M0 header uses a generic label. M2B search and named selection are in the native app; coordinate correction, parcel selection and GPS remain outside the implemented scope.

Verification on 2026-10-06: production build and all 18 tests passed. Desktop and 390 × 844 browser checks rendered the real map; pan/zoom issued new successful WMS requests. Both direct diagnostic and proxied requests returned 200 image/png. One image decoding warning occurred during viewport change/reload; the subsequent image loaded successfully. Netlify Dev also emitted an unrelated AI Gateway authorization warning from existing local account state, without blocking functions. pnpm reported a transitive Netlify CLI `unstorage`/`@netlify/blobs` peer warning. No lint configuration is included; TypeScript is checked by the build.

References: [OpenLayers ImageWMS](https://openlayers.org/en/latest/apidoc/module-ol_source_ImageWMS.html), [Netlify function routing](https://docs.netlify.com/build/functions/configuration/).
