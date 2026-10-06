# Milestones

Work one milestone at a time. The entries below describe sequence and intent, not approval to implement future milestones.

| Milestone | Status | Scope |
| --- | --- | --- |
| M0 — one-village WMS proof | **Completed** | Render one hardcoded Punjab village's real `VILLAGE_MAP` through Kisaan's controlled Netlify WMS proxy, with responsive pan and zoom. |
| M1 — Punjab Village Directory Discovery | Planned | Investigate reliable village directory sources, identifiers, coverage, update behavior, access constraints, and how village extents can be obtained. Record findings and a recommended approach. Do not build search yet. |
| M2 — village search + registry/backend | Planned | Establish a village registry and shared backend/domain boundary, then implement village search and map loading for a selected village. Decide storage from demonstrated needs; the database is currently undecided. |
| M3 — parcel selection and highlighting | Planned | Use the approved parcel service approach to select and highlight parcels/khasra numbers on the map. Scope and contracts require review before implementation. |
| M4 — GPS/location | Planned | Add location behavior once coordinate accuracy, permissions, and map alignment are validated. |

**Mobile foundation** follows once the shared backend/domain boundary is established. Android and iOS remain first-class intended production platforms; web is the initial development and validation platform.

Ownership functionality and bulk parcel downloads are not authorized by this roadmap. Each milestone requires explicit approval before work starts.
