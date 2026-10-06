# Product context

Kisaan is intended to help Punjab farmers find a village and explore its cadastral map. The primary experience is **village search → full cadastral village map → pan/zoom → parcels and khasra numbers**. The village map is the entry point; later parcel interactions should build on that context.

## Platforms

Web is the initial development and validation platform. Android and iOS are first-class intended production platforms. Product and technical decisions should support the same core village, map, and parcel experience across those clients. Mobile foundation follows once the shared backend/domain boundary is established.

## Current scope

Milestone 0 proves that one real Punjab village's cadastral map can render inside Kisaan through its own API. It uses a hardcoded village and displays Punjab's `VILLAGE_MAP` WMS image; it does not provide village search, parcel selection, location, ownership, or saved data. See [MILESTONES.md](MILESTONES.md) for sequence and status.

Ownership information is outside the approved scope. Do not add it or bulk-download parcel data without explicit approval.
