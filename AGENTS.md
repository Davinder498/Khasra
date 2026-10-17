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
