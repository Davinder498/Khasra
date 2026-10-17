# M2B — Supabase Village Registry and Bilingual Search

Status: **Approved for implementation** on `milestone-2b-village-registry-search` (branched from `main` commit `9edd696e9409f6121805b77ed8114e6e6f8c39c9`). This is an implementation scope, not evidence of completion.

## Outcome

Replace the one-village hardcoding in the *M2A native Android prototype* with a selected, registered Punjab village. A farmer can search by English/romanized alias or Punjabi/Gurmukhi source name, distinguish repeated village names by administrative context, select a village, and view its real cadastral raster through a Kisaan-controlled backend. Preserve the separate existing M0 web map workflow and proven native-coordinate WMS behavior.

## Required starting facts

Read `AGENTS.md`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/DATA-SOURCES.md`, `docs/MILESTONES.md`, and research M1, M1.1, M1.2 and M2A reports before coding. M2A has been merged to main, but its manual pinch/fit/offline/retry verification remains pending. Existing mobile code: `mobile/App.tsx`; fixed-village adapter: `netlify/functions/punjab-mobile-tiles.ts`. Punjab geographic WMS was demonstrated for M0 with WMS 1.1.1, `SRS=EPSG:4326`, longitude-latitude bounding boxes. WMS 1.3.0 EPSG:4326 rendered transparently in the bounded test. Do not assume geographic validity elsewhere.

Research M1 documented a five-level hierarchy: District → Tehsil → Kanungo → Patwar → Village. `ListsAfterLevel` yields source names in Punjabi, not official English translations. Keep hierarchy codes and GIS codes as **opaque text** with leading zeroes. **Implementation correction, 2026-10-17:** the known M0 GIS code has 16 characters and verified `01001010090949176` has 17; the earlier “15 or 16” statement was incorrect. Validation permits 15–17 digits and retains the exact returned code. Use `getVVVVExtentGeoref`'s returned GIS code, not concatenation as an assumption. Its native/unverified bounds are not longitude/latitude bounds. Sampled `hasData=false` villages include both a validly rendered village and one without usable extent; this is not a trustworthy availability determination.

Only two existing connected Supabase projects were visible during preflight, both named for BusSafe. Do **not** touch or reuse either. M2B needs a dedicated Kisaan Supabase project, created or selected explicitly; until available, code migrations and clients against configuration variables and document the deployment blocker.

## Database design

Use Supabase Postgres. Create a migration tracked in `supabase/migrations` and a small, idempotent, **verified** seed set drawn from M1 evidence plus any further individually verified village. Do not invent legal/official English names or assume statewide coverage.

Use tables suitable for the documented contract, e.g. `villages` and `village_aliases` (or better reasoned equivalents), with:

- Stable internal UUID identifier; source state code `03`; source district, tehsil, kanungo, patwar and village codes as text; original Punjabi names as returned by source (do not discard raw forms); searchable normalized names separate from raw; nullable human-curated English/romanized aliases; alias language/type/provenance.
- Unique source GIS code (text) and a unique full hierarchy path; do **not** key a village by its display name or numeric ID converted from the GIS code.
- Village map metadata: separate native bounds (coordinate system explicitly unverified) and geographic longitude/latitude bounds only when independently confirmed; map verification status such as `unverified`, `extent_verified`, `raster_verified`, `unavailable`; original `source_has_data` nullable; verification timestamp/method/evidence and source attribution/provisional-use notice. Never derive availability solely from `source_has_data`.
- Constraints validating code fields, coordinate ranges, bounds ordering and timestamps. Use indexes appropriate to modest prefix/substring search; ensure Unicode/Gurmukhi matching works. Avoid needless PostGIS adoption for a small registry.

Only the administrative registry is stored here. No parcel polygons, plot details, owner/revenue data or bulk geospatial ingestion. Preserve exact source provenance.

## API and access control

All app access to Punjab WMS/REST and registry search goes through Kisaan's Netlify API, not direct Punjab calls from the device. Implement small stable read APIs for:

1. Bounded village search (English/Punjabi/aliases and source code as appropriate), with deterministic ordering, result cap, query length validation, and explicit district/tehsil disambiguation.
2. District → Tehsil → Village fallback browsing using *seeded* coverage, not an implied statewide directory.
3. Selected-village map metadata/status and per-village XYZ tile requests.

For raster tile requests, use the selected **internal village UUID**, validate and resolve it server-side, and retrieve the approved GIS code and geographic bounds from the database. Never accept arbitrary upstream host, GIS code, WMS layer, BBOX, zoom outside range, or raw SQL supplied by the client. Keep the existing M2A tile security checks: bounded integer XYZ zoom 12–19, fixed state/layer and WMS 1.1.1 parameters, bounded upstream timeout, redirects off, PNG content-type and signature verification, safe errors. Restrict tiles to registered and specifically raster-verified, geographically bounded villages. Non-matching tiles return controlled errors. Never substitute a fabricated raster for a failed live source.

Use a Supabase **publishable key** in Netlify server environment for read operations with explicit grants and restrictive RLS. RLS is enabled on all exposed tables. Allow at most public SELECT of approved/published registry entries and aliases; no public INSERT/UPDATE/DELETE. Prefer no service-role or secret key for ordinary public reads; never put a secret in React Native/web bundles. Include database RLS regression tests; verify grants *and* policies. Keep Supabase SDK/version pinned and lockfiles committed. Include a request cap/bounds and basic abuse controls.

## Seed and source verification

- Seed the known M0 village `0808904533628011` using documented hierarchy: district `08` ਗੁਰਦਾਸਪੁਰ, tehsil `089` ਕਲਾਨੌਰ, kanungo `045` ਭੰਡਾਲ, patwar `336` ਭੰਡਾਲ, village `28011` ਨਾਨੋਹਾਰਨੀ. Its validated geographic bounds are `[75.17184189347017,31.956417233638447,75.18793049251077,31.97068918680263]`.
- Use only bounded samples from M1 to seed a few other distinct villages including a repeated-name case **only where supported by verified records**. For duplicate-name UX tests, use *synthetic fixtures in tests*, never synthetic villages presented as real in production.
- Verify at least one additional village's `srs=4326` geographic extent and resulting WMS 1.1.1 tile with nontransparent cadastral content before marking its map `raster_verified`. HTTP 200/image PNG alone is insufficient. If bounded verification fails, keep the village searchable but visibly unavailable for map; report this honestly.
- English names absent from Punjab records must be human-reviewed aliases with provenance; do not auto-label a transliteration as an official English name. Search should gracefully return Punjabi-only entries.

No statewide import or scrape. The source's licensing/reuse permission, rate limits and general spatial alignment are not established; document what cannot be claimed.

## Android UI

Add a clean mobile village-search control on the current Expo/MapLibre screen:
- Debounced search field supporting Gurmukhi, English/romanized aliases and codes; explicit loading, empty, error and retry states.
- Result rows present source village name plus English alias when verified, **district and tehsil** (and further hierarchy if needed) so homonymous villages can be distinguished.
- District → Tehsil browse fallback if search is unavailable or the user wants to navigate.
- On selection, re-key/refresh tile source by selected registry ID, change map camera/fit bounds to the selected verified geographic extent, show the chosen village in the header, update attribution/accuracy caveat, and reset loading/retry state correctly.
- If geographic bounds or raster verification is absent, show `Map not yet verified for this village` rather than a blank map or misleading automatic fit.
- Continue supporting the existing pan/pinch, fit control, offline/retry and native renderer, without swapping to WebView. Do not add device GPS.

Keep presentation usable on Android phone sizes. Business and API models should be portable to future web/iOS usage; preserve existing M0 web WMS request behavior.

## Verification and handoff

Automated:
- Root `pnpm test`, `pnpm build`, `pnpm typecheck`; `cd mobile && pnpm exec tsc --noEmit`.
- Endpoint tests for mixed scripts, duplicate names, prefix/substring aliases, no results, missing/invalid UUID, unknown village, status restriction, malformed XYZ, out-of-bounds tile, unknown/duplicate query keys, upstream timeouts and invalid PNG.
- DB migration/seed repeatability, uniqueness of hierarchy/code, leading-zero preservation, RLS/grant tests proving public reads only where allowed and public mutations are rejected.
- Ensure no credentials, raw Punjab host, upstream overrides or client-controlled GIS codes leak into mobile requests.

Manual on emulator:
1. Search the verified Gurmukhi name and approved English alias; select result and see the real M0 cadastral lines/khasra labels, not a static screenshot.
2. Search and select one *other independently raster-verified village* and confirm map/camera/tile route change; switch back and confirm no stale tiles or captions.
3. Verify duplicate-name disambiguation through fixtures or verified real duplicates, plus District → Tehsil browse.
4. Verify selection of a searchable but unverified/unavailable village produces a clear message.
5. Pan, pinch, Fit map, block Netlify/upstream, Retry after restoring it, rotate and verify small-screen layout. Do not report these as tested without running them.
6. Inspect network: only Kisaan routes from mobile; no service-role key or direct Punjab origin.

Update `docs/ARCHITECTURE.md`, `docs/DATA-SOURCES.md`, `docs/MILESTONES.md`, `README.md`, and `AGENTS.md` with the M2B approval and Supabase choice. Add `docs/research/M2B-REGISTRY-VALIDATION.md` with seeded evidence, requests/results, observed gaps, migration/deployment instructions, automated test output and manual checks (mark unrun items pending).

Work exclusively on `milestone-2b-village-registry-search`. Commit code and migration, push branch and open a PR to main for review. Do not merge automatically. **Do not deploy to existing BusSafe projects, commit env secrets, bulk ingest statewide data, build M3 parcel/ownership features, claim survey accuracy or relax existing M0 security/coordinate behavior.**
