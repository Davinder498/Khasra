# Current authorized continuation — responsive web app (2026-12-20)

Build the farmer-facing web experience first, responsive across phone, tablet, and desktop; defer native app work. The web UI is a new multi-village flow over the existing controlled village registry, live map, and per-parcel APIs. Maps/details remain public; email/password authentication only gates personal saved-village shortcuts. Obtain approval of [the web UX mockup](design/WEB-RESPONSIVE-UX-PROPOSAL.html) before implementing product UI. Do not apply Supabase migrations or hosted Auth/redirect settings until the Khasra project and requested environment/action are verified. Acceptance must include responsive browser checks, live-source failures, map pan/zoom, and authentication isolation before release.

# Android-first source integration milestone (2026-11-21)

Approved goal: build **Android before iOS**, with live BhuNaksha as the regular map, khasra and owner-information source; retain imports only for emergency source outages.

**Implemented on PR #17 (not merged):** green Kisaan Android home, location selector, live cadastral map with optional original Karam image, map-tap parcel lookup, exact khasra search, validated source plot details/ownership tabs and WMS plot selection. Live REST adapters are fixed-origin, published-village restricted and rate-limited. Owner search across the full source is unverified, so the app shows a transparent placeholder. Existing database saved-map fallback is still closed to public use pending source rights and manual outage testing.

**Concurrent backup importer:** continued in Gurdaspur from the finished Chuharpur review into Rasulpur `0808700200428280`, source inventory 798 features. First 10 geometry/area/owner requests succeeded with zero errors; the scheduled worker was then explicitly enabled to process the remainder at a 10-request-per-invocation cap and stops automatically for review on source incompleteness. No next-village or next-district auto-advance is enabled. Do not claim numeric Karam source acquisition is complete.

Remaining acceptance: Expo Android JS bundling, on-device integration, live government API status checks, material Android navigation audit, legally approved source data display/republication as applicable, genuine owner-search solution and robust district-wide map verification. **iOS remains deferred.**

# Milestones

Work one milestone at a time. The entries below describe sequence and intent, not approval to implement future milestones.

| Milestone | Status | Scope |
| --- | --- | --- |
| M0 — one-village WMS proof | **Completed** | Render one hardcoded Punjab village's real `VILLAGE_MAP` through Kisaan's controlled Netlify WMS proxy, with responsive pan and zoom. |
| M1 — Punjab Village Directory Discovery | **Discovery completed** | [Research and observed contracts](research/M1-VILLAGE-DIRECTORY-DISCOVERY.md) cover three districts, GIS codes, native extents, and availability inconsistencies. Statewide completeness and import/access policy remain unresolved. No search or registry implementation. |
| M1.1 — Village Map Availability and Alignment Validation | **Validation completed** | [Bounded WMS/image validation](research/M1.1-MAP-AVAILABILITY-ALIGNMENT.md) confirms a false-flag village renders, four nearby layers form a coherent local mosaic with seam imperfections, and M0 bounds have an exact viewport/overscan reproduction. No production changes or statewide alignment claim. |
| M1.2 — BhuNaksha Capability & Data Contract Validation | **Research completed** | [Bounded parcel/layer/PNIU catalog](research/M1.2-BHUNAKSHA-CAPABILITY-CATALOG.md) establishes sampled requests, response types, owner-text limits and measurement/geographic uncertainties. No parcel UI, ownership integration, database or viewer change. |
| M2A — React Native Native-Mapping Foundation | **Prototype completed; manual gesture/recovery validation pending** | One-village Expo/MapLibre Android prototype and controlled geographic WMS tile adapter. [Validation notes](research/M2A-NATIVE-MAP-VALIDATION.md). This is separate from the M2 village registry/search work. |
| M2B — Supabase village registry and bilingual search | **Approved; implemented for review; native manual validation pending** | Six-village Supabase sample, published-read RLS/grants, controlled search/browse/metadata/tiles APIs and selected-village Android UI. [Approved scope](M2B-IMPLEMENTATION-SCOPE.md), [validation and deployment status](research/M2B-REGISTRY-VALIDATION.md). Three geographically raster-verified villages; no statewide import. |
| M3 — parcel selection and highlighting | Planned | Use the approved parcel service approach to select and highlight parcels/khasra numbers on the map. Scope and contracts require review before implementation. |
| M4 — GPS/location | Planned | Add location behavior once coordinate accuracy, permissions, and map alignment are validated. |

The M2A mobile foundation and M2B shared backend/domain boundary now exist. Android and iOS remain first-class intended production platforms; web remains the initial validation platform. Native iOS and the remaining Android interaction/recovery checks are pending. M2B implementation does not approve M3 or later work.

Ownership functionality and bulk parcel downloads are not authorized by this roadmap. Each milestone requires explicit approval before work starts.


## Subsequent explicit authorization — statewide backend parcel import (2026-11-01)

The owner subsequently approved continuous village and parcel acquisition in the dedicated Khasra Supabase project. The parcel importer is implemented as an independently controlled five-minute Cron with a guarded queue selecting **only villages already resolved by the other village-directory Cron**. The queue advances after full source-ID/geometry reconciliation; problematic villages are quarantined for review rather than marked complete. The first village Muzaffar Pur has 478/478 imported; Nanoharni is the second village. See [Statewide parcel import](research/STATEWIDE-PARCEL-IMPORT.md). This explicit approval supersedes the preceding restriction **for backend import only**. Public owner display, measurement features, and GPS accuracy remain separate decisions.

## Current priority — district-first complete core import (2026-11-18)

At the owner's direction, work first on **one district, one village, all core parcel categories, then the next village**. The current data foundation does not import original LENGTH_KRM measurements; owner source errors remain common. **Start with Gurdaspur / Nanoharni (688 already inventoried source features).** Jalandhar / Muzaffar Pur was an earlier reference study, not the active district. An eight-source-record ownership recheck classified all eight upstream errors as empty source ownership, leaving 515 owner-available and 173 source-empty features. The 27-item source-layer catalogue includes LENGTH_KRM as MULTILINESTRING, but original numeric per-edge dimensions remain unverified. An initial 10-source-detail test passed for fresh Gurdaspur village Chuharpur (177-source-feature inventory), and the existing parcel Cron has been enabled **for this one village only** with max 10 source details per minute, a guard to skip disabled/nonmatching workers, and no automatic village/district advance. New private Supabase district plan and per-parcel category audit were applied; district auto-advance remains **disabled**. The previous statewide parcel job is now a bounded Chuharpur-only worker, scheduled once a minute and configured to stop for core-data review after the village inventory is processed. See [reference pilot](research/DISTRICT-FIRST-CORE-IMPORT.md). No claim of complete original dimensions or legal ownership should be made until separately verified.

## Chuharpur pilot reconciliation / map overlay (2026-11-20)

Chuharpur (`0808700200428279`), Gurdaspur, is now **177/177 source-feature geometry imported and reconciled**, 99 owner-available and 78 source-empty, no unresolved owner or source-ID failures. 16 original blank khasra labels are preserved; original numeric Karam edge lengths remain unavailable as structured records. Separate authenticated pixel checks show the source `LENGTH_KRM` overlay has visible raster content in native and geographic WMS for Chuharpur and Nanoharni. The mobile Nanoharni map and single-village web proof gain a safe optional source-image toggle on PR #17, subject to build and manual rendering checks. `village_core_source_review` reports eligible-for-exception-review only; no numeric-measurement or survey claim. The parcel worker **stopped in review**, automatic next-village and next-district progression are still disabled.

## Saved-map emergency backup prototype (2026-11-20)

A new private Supabase RPC generates an independently drawable **688-polygon Nanoharni** GeoJSON map from Kisaan's own database, with exact khasra/source IDs and observed-at dates and without ownership disclosure or upstream BhuNaksha requests. Netlify can serve it behind a permission-approval switch and server-only credentials; user-facing release is **disabled until approval**. Both fixed web proof and mobile selected-village app code attempt live WMS first and can render stored shapes in a separately labelled saved mode after failure. Original Karam measurement annotations, live ownership details and full statewide backups are not yet available through this fallback. Do not call this a production-ready public outage recovery until legal/source permission, build tests and device outage drills pass.

## Bounded Gurdaspur backup importer continuity (2026-11-21)

Private Supabase migration `20261122020056` adds independent emergency-backup readiness audit and a one-minute, one-Cron Gurdaspur-only handoff. It may move to the next source-resolved village **only** after all current village source IDs, valid polygons, original source area, and available/empty ownership results reconcile with zero unresolved errors. A running village remains limited to ten detail requests per invocation. This does not activate old nationwide progression or mark a village's original structured Karam measurements as saved. Initial test: Rasulpur 100/798 stored and zero failures; no actual next-village handoff has occurred yet. No iOS work.

