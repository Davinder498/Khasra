# Milestones

Work one milestone at a time. The entries below describe sequence and intent, not approval to implement future milestones.

| Milestone | Status | Scope |
| --- | --- | --- |
| M0 — one-village WMS proof | **Completed** | Render one hardcoded Punjab village's real `VILLAGE_MAP` through Kisaan's controlled Netlify WMS proxy, with responsive pan and zoom. |
| M1 — Punjab Village Directory Discovery | **Discovery completed** | [Research and observed contracts](research/M1-VILLAGE-DIRECTORY-DISCOVERY.md) cover three districts, GIS codes, native extents, and availability inconsistencies. Statewide completeness and import/access policy remain unresolved. No search or registry implementation. |
| M1.1 — Village Map Availability and Alignment Validation | **Validation completed** | [Bounded WMS/image validation](research/M1.1-MAP-AVAILABILITY-ALIGNMENT.md) confirms a false-flag village renders, four nearby layers form a coherent local mosaic with seam imperfections, and M0 bounds have an exact viewport/overscan reproduction. No production changes or statewide alignment claim. |
| M1.2 — BhuNaksha Capability & Data Contract Validation | **Research completed** | [Bounded parcel/layer/PNIU catalog](research/M1.2-BHUNAKSHA-CAPABILITY-CATALOG.md) establishes sampled requests, response types, owner-text limits and measurement/geographic uncertainties. No parcel UI, ownership integration, database or viewer change. |
| M2A — React Native Native-Mapping Foundation | **Prototype completed; manual gesture/recovery validation pending** | One-village Expo/MapLibre Android prototype and controlled geographic WMS tile adapter. [Validation notes](research/M2A-NATIVE-MAP-VALIDATION.md). This is separate from the M2 village registry/search work. |
| M2 — village search + registry/backend | Planned | Establish a village registry and shared backend/domain boundary, then implement village search and map loading for a selected village. Decide storage from demonstrated needs; the database is currently undecided. |
| M3 — parcel selection and highlighting | Planned | Use the approved parcel service approach to select and highlight parcels/khasra numbers on the map. Scope and contracts require review before implementation. |
| M4 — GPS/location | Planned | Add location behavior once coordinate accuracy, permissions, and map alignment are validated. |

**Mobile foundation** follows once the shared backend/domain boundary is established. Android and iOS remain first-class intended production platforms; web is the initial development and validation platform.

Ownership functionality and bulk parcel downloads are not authorized by this roadmap. Each milestone requires explicit approval before work starts.

