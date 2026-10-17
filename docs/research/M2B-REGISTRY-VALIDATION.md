# M2B — Village registry and bilingual search validation

Implementation and bounded verification: **2026-10-17**, branch `milestone-2b-village-registry-search`. Approved scope: [M2B implementation scope](../M2B-IMPLEMENTATION-SCOPE.md). Implementation is submitted for review; native interaction validation and production release remain pending.

## Implemented result

Supabase Postgres stores only the administrative registry and aliases in the dedicated **Khasra** project `vyszgrzpkdjrdmhizqyr` (Sachman Gold Inc.; Mumbai). The two BusSafe projects were not modified. The Android prototype searches Punjabi source names, owner-reviewed romanized aliases and source codes, browses the seeded district/tehsil hierarchy and selects a village's native raster map. The separate M0 web viewer and both existing Punjab functions are unchanged.

All app registry and Punjab access goes through the Netlify API. The backend resolves a selected internal UUID to a published, geographically bounded, raster-verified village; clients cannot supply GIS codes, upstream URLs, raw SQL, layers or BBOX. Backend requests use a publishable key with explicit read grants and RLS. The SDK rejects secret/service-role and legacy JWT keys in its read configuration. Shared contracts have no React/OpenLayers dependencies.

## Seed evidence and aliases

`supabase/seed.sql` is generated offline by `scripts/build-m2b-seed.mjs` from the checked-in M1 extent responses, source hierarchy and M2B audit. Upserts match source GIS code and retain existing generated UUIDs. Full native attribution responses remain in `source_evidence`; raw names preserve punctuation and Unicode. Native coordinates remain explicitly unverified. The source observation timestamps match M1's request audit; M0's M2A verification timestamp has date-only precision, represented as 2026-10-09 at midnight UTC.

| Source village | GIS code | Source hasData | Registry map status | Geographic rendering evidence |
| --- | --- | --- | --- | --- |
| `28011` ਨਾਨੋਹਾਰਨੀ | `0808904533628011` | true | `raster_verified` | M2A geographic validation; M2B controlled API tile |
| `30352` ਮੁਜਫਰ ਪੁਰ | `0100101009030352` | true | `raster_verified` | Fresh `srs=4326` extent and decoded/visually inspected WMS 1.1.1 tile |
| `949176` ..ਢਿਲਵਾਂ.. | `01001010090949176` | false | `raster_verified` | Fresh geographic extent and decoded/visually inspected tile despite source flag |
| `30351` ਪੂਰਨਪੂਰ | `0100101009030351` | false | `unavailable` | M1 null native extent; M1.1 blank regional test, not a universal absence claim |
| `28292` ਸੁੰਦਡ਼ | `0808700200428292` | true | `extent_verified` | M1 native extent only; geographic map remains unavailable |
| `39434` ..ਫਿਰੇਜਪੁਰ.. | `2321702520539434` | true | `extent_verified` | M1 native extent only; geographic map remains unavailable |

The user explicitly approved **Nanoharni** and **Muzaffar Pur** on 2026-10-17 as human-reviewed search aliases. They are tagged `pa-Latn` / `human_reviewed`, with project-owner approval provenance. They are not official English names. The other four villages have no invented aliases. No verified duplicate village names were found in this bounded seed; duplicate-name tests use synthetic fixtures rolled back in tests, never published production entries.

**Scope correction:** `0808904533628011` is 16 characters and `01001010090949176` is 17. The scope's original “15 or 16” claim was incorrect. The schema and adapter allow 15–17 numeric characters while preserving opaque text and leading zeroes. No GIS code is constructed by concatenating hierarchy values.

## Source and controlled API checks

Exactly four new direct Punjab requests were made by `scripts/verify-m2b-source.mjs`: one `getVVVVExtentGeoref` POST and one WMS tile GET for each of the two additional villages. Requests were sequential with 1.5-second pauses, fixed upstream host, redirects rejected and a 30-second diagnostic timeout. The [source audit](assets/m2b/request-audit.json) records decoded parameters, exact geographic extent/attribution, timestamps, image dimensions, hashes and visual review.

| Village | Geographic bounds `[west,south,east,north]` | Tested XYZ | Nontransparent / 65,536 pixels | Dark pixels |
| --- | --- | --- | --- | --- |
| `30352` | `[75.65373549295542,31.325800158692708,75.66344794051291,31.337084648664884]` | `16/46541/26756` | 63,112 | 10,077 |
| `949176` | `[75.632500963101,31.30761724533574,75.65157135943515,31.32163675530372]` | `16/46538/26760` | 65,532 | 10,901 |

Both PNGs were decoded and visually inspected: cadastral lines and khasra numbers are present, rather than merely nonzero alpha or HTTP 200. Captures: [30352](assets/m2b/tile-0100101009030352.png), [949176](assets/m2b/tile-01001010090949176.png). This confirms upstream geographic display, not surveyed or GPS alignment.

With local Netlify Dev and the hosted Khasra database, `node scripts/verify-m2b-api.mjs` passed **20 sequential API requests**. These cover both scripts/approved aliases, code search, empty search, three seeded districts, district/tehsil traversal, selected metadata, three live decoded tiles, unavailable selection, unknown UUID, out-of-bounds tile and duplicate query rejection. The [API audit](assets/m2b/api-audit.json) contains requests/results, timestamps and PNG hashes. The three live tiles had 64,898 (`28011`), 63,112 (`30352`) and 65,532 (`949176`) nontransparent pixels. The additional-village tile hashes exactly match the source diagnostic. No direct Punjab request came from mobile code. Including the later preview smoke check below, total new cadastral WMS calls for these checks were six (two source diagnostics, three through the local API and one through the deployed preview).

## Database application and access-control results

The Supabase connector returned permission errors for the new project even after the user reconnected; its list still exposed only the two BusSafe projects. The local Supabase CLI also had an invalid management token. The already-authenticated **Khasra dashboard** was therefore used to apply the tested migration inside a transaction and apply/reapply the exact tracked seed. No privileged key was retrieved or added. The published key came from Khasra's dashboard and was saved only in ignored local `.env` and server preview configuration.

Seed reapplication succeeded and preserved the UUIDs observed through the Data API. Hosted counts were **6 villages, 3 raster-verified maps, 2 aliases**. Final seed application uses the exact M1 source timestamps. The rollback-only `supabase/tests/registry-rls.sql` ran successfully on hosted Supabase and returned **“Registry RLS and grants passed; fixtures rolled back”**. It proves:

- `anon` and `authenticated` can read published records and approved aliases.
- An unpublished synthetic village and its published alias stay invisible, including through search.
- Both roles lack INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER grants on both tables.
- Actual INSERT/UPDATE/DELETE attempts fail with insufficient privilege for both roles and both tables.
- Public Unicode and alias search work; test fixtures are rolled back.

The same regression also runs in PGlite alongside structural checks for enabled RLS, invoker functions and revoked PUBLIC execute grants. Publication, alias visibility, unique GIS/full-hierarchy identities, coordinate ordering/ranges/finite values, verification evidence and timestamp constraints are covered.

**Migration history:** the migration file was created with pinned CLI `supabase migration new village_registry`. Application through the dashboard does not create a CLI migration-history entry. Before any future `db push` against this already-initialized project, authenticate/link **only Khasra**, compare the tracked schema to the live objects, then reconcile this version with:

```sh
pnpm exec supabase migration repair 20261017192948 --status applied --project-ref vyszgrzpkdjrdmhizqyr
pnpm exec supabase migration list --project-ref vyszgrzpkdjrdmhizqyr
```

This reconciliation is **pending**, not falsely recorded as complete. Do not reapply the initial CREATE TABLE migration to the populated project. For a new disposable local Supabase instance, `supabase start` and `supabase db reset --local` apply the migration/seed normally. Docker/Postgres were unavailable here; `migration list --local` returned connection refused at port 54322, so CLI local diff/pull/history validation was not claimed. Automated tests instead apply the actual migration to two fresh PGlite Postgres databases and repeat the seed.

## Configuration and deployment

Copy `.env.example` to ignored `.env` for local development. Server variables are `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`; no `VITE_` or `EXPO_PUBLIC_` credential is used. The mobile app calls the fixed local emulator origin during development and `https://khasra.netlify.app` in release. Supabase SDK 2.118.0 and CLI 2.121.0 are pinned, with lockfile committed. Supabase changelog and current RLS/API docs were checked before implementation.

The repository is linked to Netlify site `khasra` (`b80ec653-4c4c-470a-b0d5-928227c9738a`), whose repository is `Davinder498/Khasra` and production branch is `main`. M2B preview environment is configured for the dedicated Khasra project and both values were read back and matched. Netlify rejected granular function-only scopes with 403; the variables use its supported all-scopes setting **only in `deploy-preview` context**. Their names have no public-client prefix, so the Vite/Expo bundles do not expose them. No paid feature was enabled. Production environment/release and native client use of the review build remain pending; no main merge or manual production deployment is authorized by this handoff. Code-based per-IP/domain limits require successful deploy-log validation and are not claimed as tested locally. A local Netlify AI Gateway authorization warning from existing account state did not prevent functions from working.

Netlify Dev initially failed on Windows when copying pnpm-isolated Supabase dependency links (`EPERM`). Root `pnpm-workspace.yaml` now uses `nodeLinker: hoisted`, and Netlify uses esbuild. After reinstall, all six functions loaded and the live integration script passed. Mobile retains its separate dependencies/lockfile. Metro needed an explicit watch folder for `shared/`; an initial Android export caught that missing setting and the corrected export succeeded.

[Draft PR #6](https://github.com/Davinder498/Khasra/pull/6) triggered a successful [Netlify deploy preview](https://deploy-preview-6--khasra.netlify.app) for implementation commit `30836fd`. Its search API (`q=Nanoharni`), selected-village metadata and M0 XYZ tile all returned HTTP 200 against the real Khasra database. The decoded preview tile contained 64,898 nontransparent pixels and SHA-256 `1ae4e091707a2fa9f36773f32646612655b75abdae759e8a794def95df8e7c4b`, exactly matching the local API tile. This validates cloud function packaging and preview environment configuration. The preview's web page remains the preserved M0 viewer; the M2B search UI is native Android code. No production deployment or merge was performed.

## Automated verification

| Check | Result |
| --- | --- |
| `pnpm test` | **114 passed**, four files; includes 32 Postgres migration/RLS/search tests plus API/security and preserved M0/M2A suites |
| `pnpm build` | Passed TypeScript and Vite production bundle |
| `pnpm typecheck` | Passed |
| `cd mobile; pnpm exec tsc --noEmit` | Passed |
| `cd mobile; pnpm exec expo export --platform android --output-dir .expo-export-check` | Passed, 657 modules; native Android Hermes bundle generated |
| `node scripts/verify-m2b-api.mjs` | Passed 20 local API requests with hosted Khasra and live PNGs |
| Hosted rollback-only RLS regression | Passed; public mutation rejection and unpublished-row/alias filtering |
| Seed reapplication | Passed locally and hosted; UUIDs preserved |
| `pnpm exec netlify functions:build --src netlify/functions --functions .netlify/m2b-built-functions` | Passed |
| Supabase dashboard advisors after rerun | Security: 0 errors/warnings; performance: 0 errors/warnings, unused-index information expected for six rows |
| `git diff --check` | Passed |

The seed generator performs no network requests. Source verification remains a separate explicit diagnostic, and requires recorded visual review before verified seed generation. No raw owner/revenue response, PNIU, parcel geometry, credential or statewide dataset is committed.

## Manual native checks still pending

No M2B emulator interaction was reported as performed. Android export/type checks and live API imagery do not substitute for these checks:

1. Search `ਨਾਨੋਹਾਰਨੀ` and `Nanoharni`, select and inspect real cadastral lines/labels.
2. Select `Muzaffar Pur` and/or `949176`, confirm camera/source/caption change; switch back without stale state.
3. Verify district → tehsil → village browse; check duplicate-name disambiguation in synthetic test fixtures.
4. Select `30351`, `28292` or `39434` and confirm the explicit unverified-map message.
5. Pan, pinch, Fit map, outage and Retry after recovery; rotate and inspect small-phone/keyboard layout.
6. Inspect device network for Khasra-only API requests and absence of credentials/upstream overrides.

Native iOS build and M2A's earlier unrun pinch/fit/outage cases remain pending. The source reuse policy, statewide completeness, stable refresh schedule, general alignment and survey/GPS accuracy remain unresolved. M3 parcel selection, ownership and GPS are not part of M2B.
