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

At the owner's direction, work first on **one district, one village, all core parcel categories, then the next village**. The current data foundation does not import original LENGTH_KRM measurements; owner source errors remain common. **Start with Gurdaspur / Nanoharni (688 already inventoried source features).** Jalandhar / Muzaffar Pur was an earlier reference study, not the active district. An eight-source-record ownership recheck classified all eight upstream errors as empty source ownership, leaving 515 owner-available and 173 source-empty features. The 27-item source-layer catalogue includes LENGTH_KRM as MULTILINESTRING, but original numeric per-edge dimensions remain unverified. Configure an initial max 10 source-detail requests/run, without enabling the old parcel Cron or automatic district advance. New private Supabase district plan and per-parcel category audit were applied; district auto-advance remains **disabled** and the pre-existing polygon-only Cron remains paused. See [reference pilot](research/DISTRICT-FIRST-CORE-IMPORT.md). No claim of complete original dimensions or legal ownership should be made until separately verified.
