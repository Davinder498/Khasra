# Kisaan Android-first live BhuNaksha land-information experience

**Approved 2026-11-21. PR #17 unmerged.** Primary normal operation: live Punjab BhuNaksha information via controlled server routes. Imported Supabase parcel data is emergency backup only. iOS is deferred until Android feature and physical tests pass. This supersedes older M0/M2B "web first/no owner UI" scope.

## User-facing screens implemented in branch

| Screen | Live capability | Limit |
|---|---|---|
| Home | Green Kisaan entry, View village map, Khasra search, Owner entry, recent in-session khasras | Recent list is session-only, not durable |
| Select location | Punjabi/English alias search and district/tehsil browse, source GIS-code hierarchy | Public registry has only a small, published, verified subset of the imported Punjab directory |
| Cadastral map | MapLibre native Android, source-backed WMS image, pan/zoom/fit and tap inside a parcel | Verified maps only; not every village is already verified, GPS/survey precision unproven |
| Original Karam | Source WMS LENGTH_KRM image toggle for pixel-verified Nanoharni | Original numeric per-edge lengths are not stored; image may not exist elsewhere |
| Search by Khasra | Exact source getMapPlots lookup and separate source IDs when a label repeats | Bounded source inventory; no cross-village query; source errors are presented clearly |
| Parcel details | Live source getPlotInfo: original khasra, raw area, original formatted area, owner records, shares, khewat, field-area text | Source units, owner share scope and record date unverified; no fabricated conversion |
| Owner search | Clearly labelled as in development | The source has not demonstrated a safe, reliable owner-name index across parcels; the app must not invent one |
| Emergency saved map | Separate saved GeoJSON display if live map fails and gated permission is approved | Public fallback still OFF; no saved original Karam raster, no public owner-data backup API |

## Live API and trust boundaries

- The device knows only Kisaan's fixed Netlify origin. All Punjab calls originate from `netlify/lib/punjab-parcels.ts` and the controlled WMS handlers.
- `/api/punjab/parcel-at` validates a published, verified village UUID and clicked geographic position within that village, transforms sampled EPSG:4326 to UTM 43N, then calls `POST getPlotAtXY` and `POST getPlotInfo`.
- `/api/punjab/parcel-search` uses exact `getMapPlots` IDs/labels; retains duplicate khasra identifiers instead of silently merging them; capped response.
- `/api/punjab/parcel-detail` validates the requested internal source ID, khasra label and returned GIS code. It parses source text `Owner Name`, `Owner Share`, `Khewat No`, `Field Area`, `Land Type` as unverified original strings; never sums shares or asserts ownerless land.
- `/api/punjab/parcel-highlight` serves fixed-origin, selected parcel WMS `PLOT_LIST` tiles without user-supplied layer/style/source host.
- All four routes are GET-only, Netlify rate limited, non-cacheable, source-timeout bounded and use metadata lookups with a server-only publishable key. A direct public `Supabase` owner/parcels grant is NOT added.
- UTM coordinate conversion is source-internally consistent with sampled Punjab coordinates but not independently surveyed.
- App errors and information notices are honest about source failures, original measurement scope, data currency and the precise limitations.

## Tests and gates

- `tests/punjab-live-parcels.test.ts` exercises real sampled coordinate pairs, owner parsing, matching source identity, duplicate khasra, map taps, no-hit responses, upstream failures, source-origin enforcement and highlight WMS contracts. These are **mocked HTTP tests**, not proof of ongoing government uptime.
- `pnpm test` includes source API, registry API, security/RLS and saved-map fallback checks; `pnpm build` checks web/API TS and bundle.
- `cd mobile && pnpm exec tsc --noEmit` checks React Native types.
- GitHub CI also exports the Expo Android JS bundle. **This is not an APK**, and does not demonstrate a physical Android or emulator test.
- Manual emulator / physical Android acceptance is still required: Home→Village→Map→Tap Parcel→Live Details→Ownership, exact khasra search, same-label collision, source empty owner, source WMS Karam, map movement, hardware Back, background app/resume, timeout, orientation and contrast.
- Production deployment remains blocked until the PR is merged and the Netlify routes are released. Public source data license/privacy and independent Karam raster archival are separate legal/operational questions.

## Concurrent emergency importer

- Dedicated Supabase project `vyszgrzpkdjrdmhizqyr`; only Gurdaspur active; Jalandhar remains historical data.
- Rasulpur `0808700200428280`: exactly 798 source features inventoried. First ten imported records all valid, each with source map area and nonempty owner text; no unresolved import errors. The **once-a-minute** Cron is enabled, at most ten detail requests per invocation, fixed village UUID and `auto_advance=false`; further villages require safe audit/handoff.
- Source missing owner is a legitimate state; numeric Karam measurements absent and must not be silently synthesized. Source HTTP failures are separate states and are not treated as complete.
- Import is not a promise of legal ownership verification or permission to republish the downloaded data. Its purpose is resilience if the live source later goes down.

## Next technical work

1. Check Android Expo bundle output and live Android API integration against the real source; resolve any actual behavior issues without weakening source validation.
2. Verify the village search coverage versus the 13,092 already resolved directory codes. Avoid declaring all villages map-ready until geographic WMS returns real cadastral pixels; expand carefully and district-wise.
3. Investigate secure live owner search or a separately approved indexing strategy; never silently change the normal live-source rule.
4. Formalize importer automatic next-village handoff based on verified **backup coverage** while retaining an independent flag for missing structured original Karam; don't claim backup is complete when it isn't.
5. Test emergency fallback and design independent Karam-label retention only after source data reuse permission is confirmed.
