## Current implementation note — lazy live Karam coverage

Owner approved checking source Karam annotations across Punjab after the live base map loads, not through village-by-village manual allowlists. The optional source check uses a pinned directory GIS identity, exact geographic extent, fixed WMS imagery and a short-lived availability cache. Preserve no initial map delay, strict source validation, the existing UI control, and honesty about non-survey imagery. Do not infer exact numeric edge measurements or complete province-wide coverage from raster pixels. Continue prioritizing live Android over additional backup-import expansion.

---

# Current owner-approved priority — 2026-11-22

**Finish the complete live Punjab BhuNaksha Android experience first.** Every imported village should be selectable and Khasra should attempt its live cadastral map when chosen. Do not call maps “verified” or “not verified” in farmer-facing lists, messages or labels: technical source-check and sampling statuses are internal only and are NOT a government or legal certification. Show “Live map unavailable” for missing/invalid source map data, and clear temporary/connection errors for source failures. Preserve source identity/permissions, exact GIS code, accurate notices and all safety checks.

**Next phase, after the live Android experience works:** return to importing emergency-backup parcel/map data and evaluating map/data quality. Do not start new bulk import expansion or manual statewide map-verification campaigns while implementing the live experience. Existing historic imports and internal safety gates remain intact; never infer that a recorded internal raster status is legal title, cadastral accuracy or GPS survey precision. Do not activate public emergency backup without supplier/source reuse review.

---

# Current owner-approved instruction superseding historical milestone limits (2026-11-21)

**Android-first, live-source-first.** The Android app is the primary delivery product, based on Punjab BhuNaksha's live cadastral map and per-parcel owner details. The owner has explicitly approved displaying available ownership/share information, and bulk importing for independent emergency backup. Earlier "web first", "do not bulk-download", "no ownership UI" and milestone-approval statements below are superseded by this decision. Continue imports in Gurdaspur district first with source reconciliation, throttling, errors and documented Karam imagery gaps; do **not** silently relax failed-source, privacy or map-verification gates. iOS follows Android. Live owner-name search across all plots remains unproven and cannot be faked.

Keep source credentials private, use only Kisaan dedicated Supabase project, do not assume Karam units/owner shares are legally verified, and keep the public backup disabled until data reuse rights are reviewed.

---

# Kisaan project instructions

Read [docs/PRODUCT.md](docs/PRODUCT.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DATA-SOURCES.md](docs/DATA-SOURCES.md), and [docs/MILESTONES.md](docs/MILESTONES.md) before changing project scope or architecture. These documents record current decisions; update them when an approved decision changes.

- Work one milestone at a time. M0–M1.2 research and the M2A prototype are complete; M2A manual recovery/gesture checks remain pending. **M2B is explicitly approved** under [docs/M2B-IMPLEMENTATION-SCOPE.md](docs/M2B-IMPLEMENTATION-SCOPE.md). M3 and later still require separate approval.
- Preserve the primary flow: village search → full cadastral village map → pan/zoom → parcels and khasra numbers.
- Web is the initial development and validation platform. Android and iOS are first-class intended production platforms. Keep backend, GIS, and business logic usable by multiple clients rather than exclusive to the React app.
- Keep Punjab WMS and REST integrations behind a Kisaan-controlled adapter/API. Do not call Punjab services directly from a client.
- M2B selects **Supabase Postgres** for the bounded administrative village registry. Use dedicated Khasra project `vyszgrzpkdjrdmhizqyr`; never use the BusSafe projects. Keep migration/seed tracked, public reads constrained by grants and RLS, and the publishable key in Netlify server configuration only.
- Do not bulk-download parcel data or add ownership functionality without explicit approval.
- Preserve Milestone 0's proven WMS coordinate behavior until a separate, validated change is approved. Do not infer geographic correctness from its EPSG:3857 request label.
- GitHub is source control. Make scoped changes on a branch and run relevant checks before handoff.
- M2B work stays on `milestone-2b-village-registry-search`; push and open a PR to main, without automatically merging. See [validation](docs/research/M2B-REGISTRY-VALIDATION.md) for outstanding emulator/release checks. GIS codes are opaque text: observed samples include **16 and 17 digits**.
