# Punjab data sources

## Confirmed services

| Service | Confirmed role | Kisaan status |
| --- | --- | --- |
| `VILLAGE_MAP` WMS | Renders cadastral lines and khasra numbers as a map image. | Integrated for one hardcoded village in M0 through `/api/punjab/wms`. |
| `getVVVVExtentGeoref` | Village extent/georeference service. | Confirmed available; integration and response contract still to be documented during discovery. |
| `getPlotAtXY` | Finds a plot at map coordinates. | Confirmed available; not integrated. |
| `getPlotInfo` | Retrieves plot details. | Confirmed available; not integrated. |

The confirmed WMS upstream is `https://gisbhunaksha.punjab.gov.in/WMS`. The working M0 request uses WMS 1.3.0 `GetMap`, PNG, transparent `VILLAGE_MAP` layer/style, state `03`, GIS code `0808904533628011`, empty `overlay_codes`, and an EPSG:3857 label. The M0 extent and exact fixed parameters are in `src/punjab/config.ts`. The REST service endpoint URLs, query schemas, response formats, reliability, and terms have not yet been recorded in this repository; verify them during the relevant approved discovery milestone before implementation.

The current WMS image is a rendered map, not a locally maintained parcel registry. Kisaan must request Punjab WMS and REST data through its own controlled adapter/API rather than directly from web or mobile clients. Do not bulk-download parcel data. Do not introduce ownership data or functionality without explicit approval.
