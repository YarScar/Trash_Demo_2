# Kensington Gentrification & Litter Index 3D Visualizer — Product & Technical Specification

## 1. Product Overview

The **Kensington Gentrification & Litter Index 3D Visualizer** is an interactive CesiumJS web application that maps long-term urban change in Kensington, Philadelphia, compared directly against its bordering neighborhoods (**Fishtown**, **Olde Kensington**, **Norris Square**, **Harrowgate**, **Port Richmond**, and **Fairhill**) from **2017 through 2025**.

By scrubbing through an interactive year-by-year timeline and toggling thematic 3D layers on and off, users can observe the spatial relationship between neighborhood investment, building age, active construction permits, and street-level cleanliness. Rather than viewing Kensington in isolation, the map highlights the sharp boundary corridors—such as Front Street, Frankford Avenue, and Lehigh Avenue—where rapid new-construction infill and declining litter scores in Fishtown and Olde Kensington contrast with historic building stock and persistent dumping challenges in neighboring blocks.

---

## 2. Core Features & User Experience

### 2.1 Year-by-Year Timeline Scrubber (2017–2025)
* A persistent bottom timeline bar allows users to drag a slider across individual years (`2017` through `2025`) or click a **Play / Pause** button to animate the eight-year progression automatically (advancing one year every 1.2 seconds).
* Scrubbing updates the map in real time at 60fps without triggering new network requests:
  * **Litter Index Blocks** dynamically recolor to reflect that year's cleanliness score (`1.0` to `4.0`).
  * **Neighborhood Extrusions** adjust their 3D height and tint to show macro-level neighborhood averages for the selected year.
  * **Building Age & New Construction** highlights properties built on or before the selected year (`year_built <= selectedYear`), making post-2017 infill appear wave-by-wave as the slider moves forward.
  * **L&I Construction Permits** filter to display cumulative major construction and demolition permits issued up to the selected year.

### 2.2 Toggleable Thematic Layer Control Panel
* A floating top-left layer control drawer lets users toggle individual `CustomDataSource` layers on or off independently with zero latency:
  1. **Block-Level Litter Index (`2017–2025`):** Street centerlines colored on a diverging scale from emerald green (`1.0` — little/no litter) through amber (`2.5`) to crimson red (`4.0` — heavy dumping).
  2. **Neighborhood Boundaries & Averages:** Semi-transparent 3D extruded polygons for Kensington and its six comparison neighborhoods, displaying neighborhood names and average annual scores.
  3. **Building Age (Historic vs. New Infill):** Color-coded property markers/footprints contrasting pre-1940 historic rowhome/industrial fabric against mid-century stock (`1940–2009`), early spillover (`2010–2016`), and modern gentrification infill (`2017–2025`).
  4. **L&I Active Construction Permits:** Vertical 3D pins representing new construction, major structural alterations, and demolitions.
* Includes a **Quick Camera Jump** bar to fly smoothly to key comparison zones: *Overview (All 7 Neighborhoods)*, *Front St & Norris Square Border*, *Lehigh Ave Corridor (Kensington / Port Richmond)*, and *Kensington & Allegheny (K&A)*.

### 2.3 Entity Inspection Drawer
* Clicking any street block, neighborhood polygon, property point, or construction permit opens a right-hand inspection drawer:
  * **Street Block Selected:** Displays the hundred-block address, neighborhood name, current year's Litter Index score, net score delta (`2017` vs. `2025`), and an inline SVG sparkline chart plotting every available year (`2017–2025`).
  * **Neighborhood Selected:** Displays a side-by-side comparison table contrasting that neighborhood's selected-year litter score, total post-2017 new builds, and permit count against the Kensington baseline.
  * **Building / Property Selected:** Displays street address, `year_built`, building era classification, market value (`market_value`), and property category (`category_code_description`).

---

## 3. Data Architecture & Live API Integrations

All datasets are fetched live from open City of Philadelphia REST/SQL endpoints (CORS-enabled, no API keys required) and scoped spatially to the bounding box covering Kensington and its six surrounding neighborhoods (`west: -75.155, south: 39.965, east: -75.090, north: 40.015`).

### 3.1 Philadelphia Litter Index — Block-Level Scores
* **Source:** City of Philadelphia ArcGIS REST Services (`Litter_Index_Blocks`)
* **Endpoint:**
      https://services.arcgis.com/fLeGjb7u4uXqeF9q/arcgis/rest/services/Litter_Index_Blocks/FeatureServer/0/query
* **Query Parameters:**
      where=1=1
      geometry=-75.155,39.965,-75.090,40.015
      geometryType=esriGeometryEnvelope
      inSR=4326
      outSR=4326
      outFields=OBJECTID,HUNDRED_BLOCK,NEIGHBORHOOD,SCORE_2017,SCORE_2018,SCORE_2019,SCORE_2020,SCORE_2021,SCORE_2022,SCORE_2023,SCORE_2024,SCORE_2025
      returnGeometry=true
      f=geojson
* **Response Structure:** Standard GeoJSON `FeatureCollection` where each `Feature` has a `LineString` or `MultiLineString` geometry and `properties` containing `HUNDRED_BLOCK` (string, e.g., `"2400 N FRONT ST"`), `NEIGHBORHOOD` (string), and numeric annual score fields (`SCORE_2017` through `SCORE_2025`, `null` if uncollected in a given year).
* **Globe Mapping:** Converted into Cesium `Polyline` entities inside `litterBlocksSource`. Each entity stores its full `2017–2025` score map in `entity.properties`. When `selectedYear` changes, a lightweight color-update pass mutates `polyline.material` based on `scores[selectedYear]` (falling back to dashed gray if `null` for that year).
* **Pagination & Quirk Handling:** ArcGIS REST caps single queries at `2,000` records (`exceededTransferLimit: true`). The fetch helper must check `properties.exceededTransferLimit` and paginate with `resultOffset` until all street segments in the bounding box (~2,400 segments) are retrieved.

### 3.2 Philadelphia Litter Index — Neighborhood Polygons
* **Source:** City of Philadelphia ArcGIS REST Services (`Litter_Index_Neighborhoods`)
* **Endpoint:**
      https://services.arcgis.com/fLeGjb7u4uXqeF9q/arcgis/rest/services/Litter_Index_Neighborhoods/FeatureServer/0/query
* **Query Parameters:**
      where=NEIGHBORHOOD IN ('KENSINGTON','FISHTOWN','OLDE KENSINGTON','NORRIS SQUARE','HARROWGATE','PORT RICHMOND','FAIRHILL')
      outSR=4326
      outFields=*
      returnGeometry=true
      f=geojson
* **Response Structure:** GeoJSON `FeatureCollection` of `Polygon` / `MultiPolygon` features with neighborhood names and annual average scores (`SCORE_2017`–`SCORE_2025`).
* **Globe Mapping:** Rendered in `neighborhoodsSource` as translucent extruded polygons (`extrudedHeight = score * 60` meters) with subtle border outlines and floating billboard labels (`LabelGraphics`) centered on each neighborhood.

### 3.3 Building Age — OPA Properties Public Dataset
* **Source:** City of Philadelphia Office of Property Assessment via CARTO SQL API
* **Endpoint:**
      https://phl.carto.com/api/v2/sql
* **Query Parameters (`q` parameter, URL-encoded):**
      SELECT cartodb_id, location, year_built, market_value, category_code_description, ST_X(the_geom) AS lon, ST_Y(the_geom) AS lat
      FROM opa_properties_public
      WHERE the_geom && ST_MakeEnvelope(-75.155, 39.965, -75.090, 40.015, 4326)
        AND year_built IS NOT NULL
        AND year_built > 1750
        AND year_built <= 2026
      LIMIT 15000
* **Response Structure:** JSON object `{ rows: Array<{ cartodb_id: number, location: string, year_built: number, market_value: number, category_code_description: string, lon: number, lat: number }> }`.
* **Globe Mapping:** Because up to 15,000 parcels exist in the study area, building points are rendered using a Cesium `PointPrimitiveCollection` (rather than individual `Entity` instances) attached to a toggleable primitive wrapper for 60fps performance. Clicking near a point uses `scene.drillPick` to read the attached parcel metadata. Colors map by era:
  * **Pre-1940 (`< 1940`):** Warm Terracotta (`#c26d53`) — Historic industrial & rowhome stock
  * **1940–2009:** Muted Slate (`#7b8794`) — Mid-century / late-20th-century stock
  * **2010–2016:** Soft Cyan (`#38bdf8`) — Early spillover wave
  * **2017–Present (`>= 2017`):** Electric Gold (`#facc15`) — Active gentrification infill (dynamically hidden if `year_built > selectedYear` during timeline scrubbing)

### 3.4 Active Gentrification Pressure — L&I Construction & Demolition Permits
* **Source:** City of Philadelphia Licenses & Inspections via CARTO SQL API
* **Endpoint:**
      https://phl.carto.com/api/v2/sql
* **Query Parameters (`q` parameter, URL-encoded):**
      SELECT cartodb_id, permitnumber, address, permittype, typeofwork, approvedscopeofwork, EXTRACT(YEAR FROM permitissuedate) AS issue_year, ST_X(the_geom) AS lon, ST_Y(the_geom) AS lat
      FROM permits
      WHERE the_geom && ST_MakeEnvelope(-75.155, 39.965, -75.090, 40.015, 4326)
        AND permitissuedate >= '2017-01-01'
        AND permittype IN ('RESIDENTIAL BUILDING PERMIT', 'COMMERCIAL BUILDING PERMIT', 'DEMOLITION PERMIT', 'ZONING PERMIT')
      LIMIT 8000
* **Response Structure:** JSON object `{ rows: Array<{ cartodb_id, permitnumber, address, permittype, typeofwork, approvedscopeofwork, issue_year, lon, lat }> }`.
* **Globe Mapping:** Rendered in `permitsSource` as vertical 3D cylinder/line spikes (`height = 35m` for new construction, `20m` for demolitions/zoning) that appear when `issue_year <= selectedYear`.

### 3.5 Caching, Rate Limits & Failure Modes
* **Caching:** All four API queries run once on initial load via `@tanstack/react-query` with `staleTime: Infinity` (historical municipal records do not change mid-session). Scrubbing years operates strictly in-memory.
* **Rate Limits & Quirk Handling:** CARTO SQL supports up to ~60 requests/minute per IP; executing 2 SQL queries once at startup stays well below limits. If either CARTO or ArcGIS returns a non-200 response or times out, React Query surfaces an error banner for that specific layer while allowing the remaining layers and 3D base map to remain interactive.

---

## 4. Technical Architecture

### 4.1 Stack & Build Setup
* **Framework:** React 18 + TypeScript + Vite
* **3D Engine:** `cesium` + `vite-plugin-cesium` (handles all Cesium workers, assets, and CSS automatically without manual copy plugins or `CESIUM_BASE_URL` overrides).
* **Data & State:** `@tanstack/react-query` for API fetching/caching; `zustand` for synchronized UI state (`selectedYear`, `isPlaying`, `layerVisibility`, `selectedFeature`, `activeCameraPreset`).
* **Styling:** Plain modular CSS (`src/styles/*.css`) with a dark cartographic HUD aesthetic (`backdrop-filter: blur(12px)` panels floating over the full-viewport canvas).
* **StrictMode & Ion Token:**
  * `main.tsx` renders `<App />` directly without `<React.StrictMode>` so Cesium's WebGL context is never double-initialized in development.
  * Cesium Ion token is read from `import.meta.env.VITE_CESIUM_ION_TOKEN` in `.env`. On startup, `Globe.tsx` checks for a missing or placeholder token and logs a clear console warning while falling back gracefully to OpenStreetMap / ArcGIS World Imagery if Ion terrain/imagery is unavailable.

### 4.2 Viewer & Layer Lifecycle
* `App.tsx` owns `const viewerRef = useRef<Cesium.Viewer | null>(null)` and passes it down to `<Globe viewerRef={viewerRef} />` and HUD overlay components.
* `Globe.tsx` initializes `new Cesium.Viewer(containerRef.current, { ... })` inside a `useEffect`, attaches four dedicated `Cesium.CustomDataSource` instances (`neighborhoods`, `litterBlocks`, `permits`) plus a `Cesium.PointPrimitiveCollection` (`buildingAge`), flies the camera to Kensington (`lon: -75.122, lat: 39.990, height: 4200, pitch: -48°`), and calls `viewer.destroy()` on cleanup.
* Toggling a layer checkbox updates `dataSource.show = isVisible` (or `pointCollection.show = isVisible`) directly, guaranteeing instant visibility toggling without geometry rebuilds.

### 4.3 Code Documentation Standard
* All TypeScript and TSX files must be **heavily commented** with clear explanations of CesiumJS concepts (coordinate conversions, `CustomDataSource` vs. `PointPrimitiveCollection` tradeoffs, `Color.fromCssColorString`, `drillPick` picking logic, and React Query cache usage) so the project owner can read and learn from every module.

---

## 5. Project File Structure

```text
kensington-3d-visualizer/
├── .env.example                    # Template documenting VITE_CESIUM_ION_TOKEN
├── index.html                      # Root HTML entry point
├── package.json                    # Dependencies (cesium, vite-plugin-cesium, @tanstack/react-query, zustand)
├── vite.config.ts                  # Minimal Vite config using react() and cesium() plugins only
└── src/
    ├── main.tsx                    # QueryClient setup (5-min staleTime, no focus refetch) & root render (no StrictMode)
    ├── App.tsx                     # Top-level layout holding viewerRef, Globe, and floating HUD overlays
    ├── store/
    │   └── useMapStore.ts          # Zustand store for selectedYear (2017–2025), playback, layer toggles, and selected entity
    ├── api/
    │   ├── phillyArcGis.ts         # Paginated fetchers & TypeScript interfaces for Litter Index Blocks & Neighborhoods
    │   └── phillyCarto.ts          # SQL query builders & fetchers for OPA Building Age & L&I Permits
    ├── layers/
    │   ├── useLitterBlocksLayer.ts # Manages litterBlocks CustomDataSource & 60fps year-scrubber recoloring
    │   ├── useNeighborhoodsLayer.ts# Manages 3D extruded neighborhood polygons & comparison labels
    │   ├── useBuildingAgeLayer.ts  # Manages high-density PointPrimitiveCollection for 15k OPA parcels by era
    │   └── usePermitsLayer.ts      # Manages 3D extruded L&I construction/demolition spikes filtered by issue_year
    ├── components/
    │   ├── Globe.tsx               # Cesium Viewer initialization, camera presets, click/drillPick handler, and cleanup
    │   └── ui/
    │       ├── LayerControlPanel.tsx # Top-left toggle switches for all 4 layers + color legends
    │       ├── TimelineScrubber.tsx  # Bottom 2017–2025 year slider, Play/Pause animation loop, and active year badge
    │       ├── CameraPresetsBar.tsx  # Quick-fly buttons for Kensington & border corridor viewpoints
    │       └── InspectorDrawer.tsx   # Right-side detail panel with 2017–2025 SVG sparkline & neighborhood comparison
    └── styles/
        └── app.css                 # Full-screen canvas layout and translucent dark HUD panel styles