# Kisaan · Punjab land information

Kisaan uses live Punjab BhuNaksha cadastral maps and land records. Android is the primary mobile app. The [Netlify web app](https://khasra.netlify.app/) mirrors the Android screens and supports desktop and mobile browser testing.

Both apps let you browse by district and optional tehsil, search villages by Punjabi or English spelling or code, pan and zoom the cadastral map, select a parcel on the map, and search by exact khasra number. Parcel details show the source-reported area and available ownership entries. Original Karam annotations appear by default when BhuNaksha provides them. The map toggle keeps your choice as you switch villages during the session. Recent khasra selections last for the current session. The Owner screen explains the status of owner-name search across parcels.

Karam labels are original map imagery. The app does not calculate legal dimensions, interpret raw area units, or determine title. Verify official Jamabandi and revenue records for legal use. Imported parcel data is for emergency backup. The web and Android apps can offer an approved saved map only when the server publishes one for the selected village.

## Run locally

Use Node.js 22.12+ and pnpm 11.28.5.

```sh
pnpm install --frozen-lockfile
# Copy .env.example to .env and configure the dedicated Khasra Supabase project.
pnpm dev
```

Open http://localhost:8888. Netlify Dev runs the web app and its API together. Vite's port 5173 serves the frontend alone. The Supabase publishable key belongs in the server environment. Use only the dedicated Khasra Supabase project. No service-role key is needed.

```sh
pnpm test
pnpm build
node scripts/test-openlayers-startup.mjs
```

The last command uses Chrome and a local fixture to check rendered map pixels in the Android test renderer and the standalone web app. You can set `CHROME_BIN` to the installed Chrome executable. See [mobile/README.md](mobile/README.md) for the native app.

## Map and API

- `src/web/` implements the browser screens and OpenLayers map. A whole-village image remains available during pan and zoom. The browser requests sharper imagery after the gesture and draws one cadastral image at a time.
- `shared/` contains village and parcel contracts, source image bounds and sizing, and selection against approved saved map geometry.
- `netlify/functions/` serves controlled village directory, map, Karam and parcel endpoints. The browser and Android do not call Punjab services or Supabase directly.
- `android-map-pilot.html` is the dedicated test page used by the opt-in Android OpenLayers renderer.

Changes are reviewed through GitHub. Netlify reads `netlify.toml` and publishes the production site from `main`. Deploy Previews use the same server environment requirements as the production web app.

## Browser review

1. On a phone-sized screen and on desktop, open **View village map**. Browse a district or search **Uggi**, then select **ਉੱਗੀ-1**.
2. Confirm that the map renders and that it stays visible when dragging and zooming. Use **Fit map** to return to the full village. When the Karam layer appears, check that the markings align with the cadastral lines. Turn it off and back on using the Karam control.
3. Select a field and open its details. Check **Land details**, **Ownership** and **More**. Search for the same khasra in the same village and confirm the appropriate parcel appears.
4. In browser developer tools, check `/api/punjab/village-image` for the base and optional Karam PNG responses. Block the initial image request to check the retry state.

See [product scope](docs/PRODUCT.md), [architecture](docs/ARCHITECTURE.md), and [source details](docs/DATA-SOURCES.md).
