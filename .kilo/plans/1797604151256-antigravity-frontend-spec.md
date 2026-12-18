# Frontend Refactor & Polish Handover — Google Antigravity

**Project:** HubSpot Geo (India-first, Jammu MVP)
**Scope:** `apps/web` only (Astro 4 + TypeScript + Tailwind)
**Out of scope:** `packages/core`, `packages/api`, `packages/cities`, `packages/data-pipeline`, tests, and all root config changes
**Reference images:** `design/homepage-dekstop.png`, `design/homepage-mobile.png`, `design/playground-dekstop.png`
**Prepared:** 2026-12-18

> **Read this document first.** It is the single source of truth for the frontend refactor. It contains exact repo facts extracted from the current code. Where this spec and the code disagree, the code is the factual baseline and the spec says what to correct. Do not invent APIs, IDs, ports, or response fields.

---

## 0. Agent operating rules

1. **Only modify `apps/web/`.** You may edit `apps/web/src/**`, `apps/web/public/**`, `apps/web/package.json`, `apps/web/astro.config.mjs`, `apps/web/tailwind.config.mjs`, and `apps/web/README.md`. Do not modify anything under `packages/**` or root `package.json`.
2. **If a required fix needs a package change, stop and report it.** Do not patch `packages/core` or `packages/api` to make the frontend work. The frontend must consume the existing public API and exports.
3. **Use the real data.** Jammu config: 43 hubs (34 active + 9 inactive). Client bundle: 34 active hubs, 68 grid cells, version `28985fae`. Use real pincode string IDs (`180001`, `180002`, `180020`, `181204`, etc.). Never use synthetic IDs such as `hub_jammu_*`.
4. **No forbidden patterns:**
   - No `resolveServiceability` function/import. Use `HubRegistry.resolve()`, `loadBundleFromUrl()`, or `createRegistryFromBundle()`.
   - No port `8080`. API is `http://localhost:3000`; Astro dev is `http://localhost:4321`.
   - No third-party reverse-geocoding or map-tile API calls in core logic. The frontend should not depend on a tile server for the visual map.
   - No JSX, no `className`, no TypeScript type annotations inside `.astro` templates or client `<script>` tags. Astro templates are HTML + expressions.
   - No raw JSON/code text interpolated directly into HTML. Precompute strings/snippets in frontmatter and render them safely (`set:html` for trusted precomputed content only).
5. **Determinism and offline tests.** Unit/test logic must be deterministic and must not call the network. The existing package suite is the source of truth; do not edit its tests.
6. **Incremental work.** Implement in phases: (a) shared layout/design tokens, (b) home hero + content, (c) playground, (d) docs, (e) responsive/a11y/verification. Run `npm run build:web` and `npm run test` after each phase and before finishing. Report the phase, files changed, and results.

### How to read the Stitch reference images

The three PNGs in `design/` are the visual reference (Stitch exports). Use your **vision/image-reading** capability on them before designing each page:

- `design/homepage-dekstop.png` — desktop landing page composition, spacing, card rhythm, hero placement, code-block styling, domain cards.
- `design/homepage-mobile.png` — mobile landing page: stacking, tap targets, hero/card behavior, no clipped content.
- `design/playground-dekstop.png` — playground split-pane composition, map/inspector proportions, legend, result/trace panels, dark JSON styling.

If a detail is not legible in the image, follow the explicit tokens and requirements in Section 2. Do not guess colors or copy. The images are references, not a substitute for the exact data and API facts below.

---

## 1. Exact repo facts (verified from the current tree)

### 1.1 Root `package.json`

Workspaces:

```json
["packages/*", "apps/web"]
```

Scripts (actual, verbatim):

```json
{
  "test": "vitest run",
  "typecheck": "tsc --noEmit",
  "etl:jammu:raw": "tsx packages/data-pipeline/scripts/generate-jammu-config.ts",
  "etl:jammu:hubs": "tsx packages/data-pipeline/scripts/build-jammu-hubs.ts",
  "etl:jammu": "npm run etl:jammu:raw && npm run etl:jammu:hubs",
  "bundle:jammu": "tsx packages/data-pipeline/scripts/build-bundles.ts",
  "bundle:all": "npm run bundle:jammu",
  "build:web": "npm run build --workspace=apps/web",
  "verify:pack": "cd packages/core && npm pack --dry-run 2>&1 | head -40"
}
```

**Important correction:** there is **no root `dev:web` script**. The correct frontend dev commands are:

- From root: `npm run dev --workspace=apps/web`
- Or from `apps/web`: `npm run dev` (Astro default port `4321`)

The root `build:web` command is correct and runs `npm run build --workspace=apps/web` (Astro build, static output to `apps/web/dist`).

The API has no `dev` script in `packages/api/package.json`. Start it with:

```bash
npx tsx packages/api/src/server.ts
```

It listens on `0.0.0.0:3000` and logs `http://localhost:3000`.

Do not add a root `dev:web` script as part of this frontend task (that would be a root/package change). Use the workspace command instead. If the README currently says `npm run dev:web`, correct the README to the workspace command.

### 1.2 `packages/core/src/index.ts` — exact public exports

This is the complete export surface. Use these names/signatures; do not invent alternatives.

```ts
export {
  EARTH_RADIUS_KM,
  EPSILON_KM,
  haversineDistance,
  isWithinKm,
  expandBbox,
  emptyBBox,
  bboxFromPoints,
  bboxContains,
  pointOnSegmentKm,
  overlapPolicy,
} from './geo-utils';

export type { Point, BBox, HubId } from './types';
export type { Shape } from './types';

export { CircleShape } from './shapes/circle';
export { PolygonShape } from './shapes/polygon';
export { HexagonShape } from './shapes/hexagon';

export { cellIndex, cellKey, GridIndex } from './spatial-index';
export type { SpatialIndex } from './spatial-index';

export type { ResolveResult } from './hub-registry';
export { HubRegistry } from './hub-registry';

export type { HubRecord } from './hub-source';
export type { HubSource } from './hub-source';

export type {
  BundleShape,
  BundleCircle,
  BundlePolygon,
  BundleHexagon,
  BundleHub,
  CityBundle,
  BundleInputHub,
} from './bundle';

export {
  buildBundle,
  loadBundle,
  shapeFromBundle,
  createRegistryFromBundle,
  loadBundleFromUrl,
} from './bundle';
```

Exact signatures/behavior worth knowing:

**Geo utilities (`geo-utils.ts`)**

- `EARTH_RADIUS_KM = 6371` (not 6371.0088; the current docs snippet is wrong).
- `EPSILON_KM = 0.001` (1 meter).
- `haversineDistance(a: Point, b: Point): number` — great-circle km.
- `isWithinKm(a: Point, b: Point, radiusKm: number): boolean` — `distance <= radiusKm + EPSILON_KM`.
- `emptyBBox(): BBox` — infinite sentinel bbox.
- `expandBbox(bbox: BBox, point: Point): BBox` — **second argument is a point, not km** (docs snippet wrong).
- `bboxFromPoints(points: Point[]): BBox`.
- `bboxContains(bbox: BBox, point: Point): boolean` — inclusive bounds.
- `pointOnSegmentKm(p, a, b, ref): boolean` — planar projection with EPSILON_KM.
- `overlapPolicy(a, b): 'a' | 'b'` — order is: **smaller area wins → lower priority wins → nearer anchor distance wins → lexicographically smaller hubId wins**. This is the full deterministic policy. “Smaller area wins; if equal, lower priority” is only the first two steps.

**Types (`types.ts`)**

- `Point = { lat: number; lng: number }`
- `BBox = { minLat: number; maxLat: number; minLng: number; maxLng: number }`
- `HubId = string`
- `Shape` interface: `contains(point: Point): boolean`, `bbox(): BBox`, `areaKm2(): number`.

**Shapes**

- `CircleShape` constructor: `(center: Point, radiusKm: number)`. `contains` uses `haversineDistance(center, point) <= radiusKm + EPSILON_KM`. Boundary counts **INSIDE** because of the epsilon. `areaKm2()` is `Math.PI * radiusKm ** 2`.
- `PolygonShape` constructor: `(geojson: GeoJSONPolygon)` where `GeoJSONPolygon = { type: 'Polygon'; coordinates: number[][][] }`. Uses ray casting plus `pointOnSegmentKm`; boundary counts inside. `areaKm2()` is approximate planar area.
- `HexagonShape` constructor: `(center: Point, radiusKm: number)`. **Current implementation is a stub:** `contains()` returns `false`, `bbox()` returns `emptyBBox()`, `areaKm2()` returns `0`. Do not rely on it for MVP functionality. Jammu data is circles only. Docs must not claim a working hexagon. If a hexagon is needed, it is a package change and therefore out of scope for this frontend task.

**Spatial index (`spatial-index.ts`)**

- `cellIndex(coord: number, cellSize: number): number` — `Math.floor(coord / cellSize)` (docs snippet signature is wrong).
- `cellKey(col: number, row: number): string` — `` `${col},${row}` ``.
- `SpatialIndex` interface: `query(bbox: BBox): HubId[]`, `insert(hubId, shape)`, `remove(hubId)`, `clear()`.
- `GridIndex` constructor: `(cellSize = 0.05)`. It indexes shapes by their bbox across cells. `query(bbox)` returns candidate IDs only. `fromPrecomputed(cellSize, cells: Record<string, string[]>, shapes: Map<HubId, Shape>)` rebuilds from a bundle grid. `getShape(hubId)` exists but is not exported as part of the class docs; the index is private on `HubRegistry`.

**Hub registry (`hub-registry.ts`)**

- `ResolveResult` shape: `{ serviceable: boolean; hubId?: HubId; distanceKm?: number; matchedShapes?: HubId[] }`.
  - `matchedShapes` is the **plural** array of all containing hub IDs. There is no `matchedHubs`, `overlapWinner`, or `metadata` in `ResolveResult`.
  - When unserviceable, the object is effectively `{ serviceable: false }` (optional fields omitted by the registry).
  - `distanceKm` is distance from the query point to the **winner's anchor** (center for circles), not distance to the shape edge.
- `HubRegistry` constructor: `(config: { hubs: Array<{ id, shape, anchor?, priority?, active? }>, index: SpatialIndex })`.
- `registerHub(hub)` — **inactive hubs (`active === false`) are never inserted and never match**; they are silently skipped.
- `registerPreindexedHub(hub)` — assumes the shape is already in the index and does **not** check `active`. Do not use this for inactive data.
- `resolve(point)` — queries the index (pre-filter), then calls `shape.contains(point)` on each candidate (final decision), then applies `overlapPolicy`. Returns the winner and `matchedShapes`.
- `getHub`, `listHubs`, `removeHub`.
- Important: `loadBundle()` builds a registry and calls `registerPreindexedHub` for **every** hub in the bundle without filtering `active`. The Jammu bundle contains only active hubs, so this is fine today. Do not assume `loadBundle` filters inactive hubs in general. If you ever load a full 43-hub bundle, filter to active or use `HubRegistry` + `registerHub` with `active: false`.

**Bundle (`bundle.ts`)**

Types: `BundleCircle`, `BundlePolygon`, `BundleHexagon`, `BundleShape`, `BundleHub` (`id`, `name?`, `shape`, `priority`, `active?`, `metadata?`), `CityBundle` (`city`, `version`, `generatedAt`, `grid: { cellDeg; cells: Record<string, string[]> }`, `hubs`), `BundleInputHub` (`id`, `name?`, `shape`, `priority`, `active?`).

Functions:

- `buildBundle(city: string, hubs: BundleInputHub[], cellDeg = 0.05): CityBundle`
  - Computes a stable hash version from all input hubs (including inactive) + cell size.
  - **Serializes only active hubs in `bundle.hubs`** (`activeHubs.map(...)`). Inactive hubs are not in the bundle array.
  - Builds `grid.cells` from active hubs only.
  - This is why the public bundle has 34 hubs while the config has 43.
- `loadBundle(bundle: CityBundle): HubRegistry` — builds shapes, anchors, priorities, and a `GridIndex.fromPrecomputed`; registers every entry with `registerPreindexedHub` (no active filter).
- `shapeFromBundle(shape: BundleShape): Shape` — circle/hexagon/polygon constructors.
- `createRegistryFromBundle(bundle: CityBundle): HubRegistry` — alias for `loadBundle`.
- `loadBundleFromUrl(url: string, fetchImpl?: typeof fetch): Promise<{ registry: HubRegistry; version: string }>` — fetch + JSON + `loadBundle`; throws on non-OK.

### 1.3 Jammu data: exact counts, IDs, and presets

**Full config: `packages/cities/generated/jammu.json`**

- 43 hubs total.
- 34 active (`active !== false`).
- 9 inactive (`active === false`): `180004`, `181111`, `181131`, `181201`, `181202`, `181204`, `181207`, `181224`, `184210`.
- All shapes are circles. `180001` (Jammu HO) has `radiusKm: 10`, `priority: 1`. Every other hub has `radiusKm: 7`, `priority: 2`.
- `180004` (Gandhinagar HO) is inactive and shares the exact center of `180001` (`32.6984722, 74.8575833`).
- `181204` (Pallanwala SO) is inactive at `32.8403333, 74.4666667`.

**Client bundle: `apps/web/public/jammu.bundle.json`**

- 34 hubs (active only; 0 inactive entries).
- 68 grid cells.
- `grid.cellDeg = 0.05`.
- `version = "28985fae"`.
- `generatedAt = "2026-12-18T09:24:21.017Z"`.
- File size: **30,219 bytes raw** (about 29 KB). The project copy claims “~20 KB gzipped”; treat ~20 KB as the compressed/communication figure and 30,219 bytes as the raw file size.
- All hub entries are circles with `shape.center.lat/lng` and `shape.radiusKm`.
- This is the asset the browser loads for the zero-dependency client demo. It is active-only. Do not expect inactive hubs or a 43-hub roster here.

**Hero/playground mandatory presets (real IDs and coordinates)**

| Pincode | Name | Lat | Lng | Radius km | Priority | Active |
|---|---|---|---|---:|---:|---|
| `180001` | Jammu HO | 32.6984722 | 74.8575833 | 10 | 1 | yes |
| `180002` | Talab Tillo SO | 32.722613 | 74.837554 | 7 | 2 | yes |
| `180020` | TRIKUTA NAGAR | 32.69575 | 74.87556 | 7 | 2 | yes |
| `181204` | Pallanwala SO | 32.8403333 | 74.4666667 | 7 | 2 | **no (inactive)** |

Additional real presets may be used, but the four above are mandatory. The current playground’s “Pallanwala (Inactive)” preset is wrong: it uses `32.830701, 74.752616` and `hubId: "181208"` (Bawa Talab, active). Replace it with `181204` at `32.8403333, 74.4666667` and mark it inactive. The current “Delhi (Unserviceable)” preset is outside Jammu; if retained, label it “Outside coverage (Delhi)” as a negative control, not as a Jammu hub. The hero should use the four real Jammu presets above.

**Data-model rule**

- `packages/cities/generated/jammu.json` is the full roster (43) and the source for inactive hubs and build-time stats.
- `apps/web/public/jammu.bundle.json` is the active-only client bundle (34) for the zero-dependency path.
- `buildBundle` serializes active hubs only. The API `GET /api/v1/hubs` defaults to all 43 unless `includeInactive=false`.
- Docs must state this explicitly. The current docs claim inactive hubs are serialized in `CityBundle.hubs`; that is false for the generated Jammu bundle.

### 1.4 `packages/api` — exact routes, shapes, and port

Server: `packages/api/src/server.ts` listens on `port: 3000`, `host: '0.0.0.0'`, logs `http://localhost:3000`.

**`POST /api/v1/resolve`**

- Body (Zod `ResolveBodySchema`): `{ lat: number (-90..90), lng: number (-180..180), city?: string (default `"jammu"`) }`.
- Success `200` — the route returns only these keys (conditional spreads):
  ```json
  { "serviceable": true, "hubId": "180001", "distanceKm": 0.0, "city": "jammu" }
  ```
  When unserviceable:
  ```json
  { "serviceable": false, "city": "jammu" }
  ```
  There is **no** `matchedHubs`, `overlapWinner`, or `metadata` in the HTTP response. The in-core `ResolveResult` has `matchedShapes`, but the route does not serialize it.
- `400` invalid body:
  ```json
  { "error": "Invalid request body", "issues": { "lat": ["..."], "lng": ["..."] } }
  ```
  (exact `issues` shape comes from Zod `flatten().fieldErrors`).
- `404` unknown city:
  ```json
  { "error": "Unknown city: <city>" }
  ```

**`GET /api/v1/hubs`**

- Query: `city` (default `"jammu"`), `includeInactive` (`"true"` default, `"false"` excludes inactive; any other value is treated as include-all).
- Success `200`:
  ```json
  {
    "city": "jammu",
    "count": 43,
    "activeCount": 34,
    "hubs": [
      {
        "id": "180001",
        "name": "Jammu HO",
        "shape": { "type": "circle", "center": { "lat": 32.6984722, "lng": 74.8575833 }, "radiusKm": 10 },
        "priority": 1,
        "active": true
      }
    ]
  }
  ```
  - Default (`includeInactive` not `"false"`): `count` = 43, includes inactive entries with `"active": false`.
  - `includeInactive=false`: `count` = 34, active only; `activeCount` remains 34.
  - `activeCount` is always the number of active hubs in the full config (34).
- `404` unknown city: `{ "error": "Unknown city: <city>" }`.
- There is **no** `GET /api/v1/hubs/:id` route. The current docs incorrectly advertise it.

**`GET /api/v1/bundles/:city`**

- Reads `packages/cities/generated/<city>.bundle.json` (not the public copy) and returns the full `CityBundle` JSON.
- Jammu: `version = "28985fae"`, 34 hubs, 68 cells, `cellDeg = 0.05`.
- Sets `ETag: "28985fae"` and `Cache-Control: public, max-age=31536000, immutable`.
- If `If-None-Match` matches the ETag, returns `304` with no body.
- `404` unknown city or missing bundle: `{ "error": "Bundle not found for city: <city>" }` or `{ "error": "Unknown city: <city>" }`.

**`GET /health`**

Success `200` (shape):

```json
{
  "status": "ok",
  "cities": ["jammu"],
  "hubCounts": { "jammu": { "total": 43, "active": 34 } },
  "bundleVersions": { "jammu": "28985fae" }
}
```

`hubCounts` comes from the full config (43/34); `bundleVersions` comes from the generated bundle file (28985fae). If the generated bundle were missing, the key would be absent; it exists today.

**Frontend data rule**

- Static client pages should use `/jammu.bundle.json` (34 active, 68 cells, version 28985fae) for the zero-dependency demo.
- If the playground needs the full 43-hub roster for inactive rendering/inspection, generate a separate full-roster asset from `packages/cities/generated/jammu.json` at build time inside `apps/web` (see Section 4), or fetch `/api/v1/hubs?includeInactive=true` only when explicitly running the API on port 3000. Do not modify the 34-hub bundle or packages.
- Resolution must use the active-only 34-hub registry/bundle so inactive hubs can never win. If you render the full 43, keep the resolution path separate from the render path.

### 1.5 Current `apps/web` structure and known defects

```
apps/web/
├── astro.config.mjs          # static output, site https://hubspot-geo.dev, Tailwind, assets/assets
├── tailwind.config.mjs       # content ./src/**/*; default theme
├── tsconfig.json             # extends astro/tsconfigs/strict
├── package.json              # Astro 4, Tailwind, Leaflet 1.9.4, @hubspot-geo/core file dep, vitest
├── public/
│   └── jammu.bundle.json     # 34 active hubs, 68 cells, 28985fae, 30,219 bytes
├── dist/                     # build output (do not edit)
├── README.md                 # has incorrect dev:web command and Leaflet/OSM assumptions
└── src/
    ├── layouts/BaseLayout.astro
    ├── pages/index.astro
    ├── pages/playground.astro
    ├── pages/docs.astro
    ├── components/CodeBlock.astro
    ├── content/docs/*.txt    # raw code snippets imported with ?raw
    ├── content/docs/snippets.ts
    ├── scripts/              # empty
    └── styles/               # empty (BaseLayout has a global <style>)
```

**BaseLayout.astro** (lines 1–163)

- Fonts: Inter + JetBrains Mono from Google Fonts; warm cream `bg-[#FAF9F5]`; sticky nav; mobile menu toggle; footer; global grid pattern (`40px 40px`, `rgba(0,0,0,0.03)`); focus ring `#0f766e`; copy-button positioning.
- It references `/favicon.svg`, but **`apps/web/public/favicon.svg` does not exist**. Add it (or change the href) as part of polish.
- Nav links: `/`, `#algorithm`, `#bundle`, `/docs`, `/playground`; CTAs `/docs#rest-api` and `/playground`.
- The mobile menu and scroll-spy scripts work; the nav highlight logic is basic.

**`index.astro`** (506 lines)

- Frontmatter reads `packages/cities/generated/jammu.json` and `public/jammu.bundle.json` with Node `fs` at build time. It computes 43 total, 34 active, 9 inactive, 34 bundle hubs, 68 cells, version, cell size.
- Hero right card currently renders **all 34 active circles** into one SVG, producing a green blob. This is the critical visual defect.
- Hero presets are four non-inactive points (Jammu HO, Rehari, Cantt, Univ Campus), not the required four real pincodes including inactive `181204`.
- Domain cards use emoji icons (`🏪`, `🚗`, `🍽️`, `🔧`, `📍`) and generated HTML; they need clean inline SVG icons.
- The curl example claims response fields `matchedHubs`, `overlapWinner`, and `metadata`, which the actual API does not return. It also uses `localhost:3000` correctly.
- Step 4 text says “smaller area wins → lower priority → nearest anchor → stable hubId” and names `180001` as demo winner. Keep the full policy; clarify that `180001` wins at its own center because it is the containing hub, not because a larger area wins.
- The quickstart/CDN snippet is mostly correct but should be aligned to the real `ResolveResult` (`matchedShapes`, no `metadata`).
- Stats grid: ~20 KB, ~1 ms, 34 active, 9 inactive, 68 cells, MIT. Good, but clarify raw vs gzipped and active-only bundle.

**`playground.astro`** (545 lines)

- Uses Leaflet 1.9.4 + OpenStreetMap raster tiles (`https://{s}.tile.openstreetmap.org/...`), default blue markers/circles, and a blue theme. This conflicts with the required custom geometric SVG grid map and emerald/amber palette.
- Presets include the wrong Pallanwala coordinates/ID (see 1.3) and a Delhi negative control.
- It fetches `/jammu.bundle.json` (34 active), builds `createRegistryFromBundle`, and accesses `registry.index.cells` (private runtime field) to build the trace. Prefer reading `bundle.grid.cells` directly or exposing a supported helper; do not depend on private fields.
- Result mapping builds `matchedHubs: result.matchedHubs` and `overlapWinner: result.overlapWinner`, but the core result exposes `matchedShapes`. Those fields will be `undefined`. Map `matchedShapes` and derive `overlapWinner` client-side for display, clearly labeled as UI derivation.
- `updateBundleStats` reports inactive 0 because the bundle is active-only. If the full 43 roster is shown, stats must say 34 active / 9 inactive from the full config.
- It has a split-pane layout, presets, manual lat/lng inputs, layer toggles, 4-step trace, result JSON, copy, and clear-highlight. The structure is a good base; replace the map/theme/presets/result mapping per Section 3.
- No lat/lng range validation beyond `isNaN`; add WGS84 bounds and clear error states.

**`docs.astro`** (343 lines)

- Uses `import ... from '../content/docs/*.txt?raw'` and `set:html={...}` for code snippets. This is the correct pattern and must be preserved. The raw imports avoid esbuild `Expected "}" but found ":"` errors from inline code/text.
- Sidebar anchors: Quickstart, Core API Reference, Shapes, Spatial Index, Hub Registry, Bundle API, ETL CLI, Active/Inactive Hubs. Sticky desktop sidebar; copy buttons; scroll-spy; smooth scroll.
- Incorrect/legacy claims to fix:
  - Advertises `GET /api/v1/hubs/:id`, which does not exist.
  - Says both active and inactive hubs are serialized in `CityBundle.hubs`; the generated bundle is active-only.
  - `core-api.txt` says `EARTH_RADIUS_KM` is `6371.0088` (core is `6371`), `expandBbox(bbox, km)` (actual `(bbox, point)`), `cellIndex(lat, lng, cellDeg)` (actual `(coord, cellSize)` returning a number), and shows `Shape` without `areaKm2()`. Correct the snippet or stop advertising it as the exact API.
  - Says HexagonShape is a working flat-top hexagon; it is a stub (`contains` false, empty bbox, zero area). Document it as unimplemented/MVP-excluded or remove the functionality claim.
  - Uses blue (`text-blue-600`, `bg-blue-50`) instead of the emerald brand accent.
  - Does not include the exact `/health`, `/bundles/:city`, or the 43-vs-34 data model callout.
- `apps/web/src/content/docs/hexagon-shape.txt` only constructs a `HexagonShape`; it does not demonstrate behavior. Keep it only if the text clearly labels it a stub.

**Astro guardrails (critical)**

1. **Frontmatter = build-time Node/TS.** You may `import fs from 'fs'`, `import path from 'path'`, read files, `JSON.parse`, compute strings, and pass them to the template. The current `index.astro` uses:
   - root: `path.join(import.meta.dirname, '../../../..')`
   - cities: `root/packages/cities/generated`
   - public: `path.join(import.meta.dirname, '../../public')`
   Keep this pattern. Do not use `fs` in a client `<script>` (browser has no Node fs).
2. **Template = HTML + expressions, not JSX.** Use `class`, not `className`. Do not write TypeScript annotations, generics, or JSX-style self-closing components in the template. Astro components can have TS frontmatter, but the markup is HTML.
3. **Never interpolate raw JSON/code text directly.** Do not write `{JSON.stringify(obj)}` or literal `{ key: value }`/code inside HTML where it can break parsing or produce escaped/incorrect markup. Instead:
   - Precompute a string in frontmatter (e.g., `const svgMarkup = \`...\`;`), then render with `<div set:html={svgMarkup} />`.
   - For code snippets, import `*.txt?raw` and render with `set:html`, or store a precomputed template string.
   - For user-supplied values, use DOM APIs/textContent, not `innerHTML`/`set:html`; `set:html` is for trusted precomputed content only (XSS risk).
4. **`docs.astro` snippet pattern.** Keep `import snippet from '../content/docs/name.txt?raw'` and `<code set:html={snippet}></code>`. This avoids the esbuild error `Expected "}" but found ":"` that occurs when raw code containing `:`/`}` is placed directly in the Astro template. Do not “fix” this by converting docs to JSX or by inlining raw code.
5. **`set:html` safety.** Only use it for build-time-trusted strings (SVG markup, imported snippet text, precomputed HTML). Never feed it request/user input. If building HTML strings in a client script from data, escape values or create elements with `textContent`.
6. **Astro 4 static output.** No adapter, no server. The API is a separate Fastify service on 3000. The frontend must work from static files; any optional API integration is explicit and dev-only.
7. **Tailwind.** Tailwind 3.4 via `@astrojs/tailwind`; global CSS can live in a `<style is:global>` or `src/styles/global.css` (the latter is currently empty/missing). Keep the existing `bg-grid-pattern`, focus ring, and font faces. Do not switch to a UI framework or add runtime CSS-in-JS.
8. **Client scripts are browser JS.** No TypeScript annotations, no Node imports, no top-level `fs`. Top-level `await` is allowed in modules if needed, but prefer init functions with error states.
9. **Build-time stats must be real.** Read the config/bundle at build time; do not hardcode 43/34/9/68 unless the file is genuinely static and you also add a build-time assertion. Prefer computed constants and label them.
10. **Favicon and assets.** Add `apps/web/public/favicon.svg` (the layout references it but it is missing). Keep `jammu.bundle.json` in `public/` so Astro copies it to `dist/`.

---

## 2. Visual system (mandatory)

### 2.1 Reference images

| File | Use |
|---|---|
| `design/homepage-dekstop.png` | Desktop landing composition, hero, cards, code blocks, domain cards |
| `design/homepage-mobile.png` | Mobile landing stacking, spacing, tap targets |
| `design/playground-dekstop.png` | Playground split-pane, map/inspector, legend, trace/JSON |

Open them with vision. Match the composition and hierarchy; the exact tokens below override any ambiguity.

### 2.2 Palette and styling

- **Background:** warm cream `#FAF9F5` (`bg-[#FAF9F5]`), with a subtle square grid:
  - `background-image: linear-gradient(rgba(0,0,0,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(0,0,0,0.03) 1px, transparent 1px);`
  - `background-size: 40px 40px;`
  - Apply to hero/ambient sections, not inside white cards.
- **Cards:** white `#FFFFFF`, 1px border `#e4e4e7` (zinc-200), `rounded-xl` (12px), `p-5`/`p-6`, subtle `shadow-sm` optional, hover border `#d4d4d8` (zinc-300) and `transition-colors`.
- **Accent:** emerald-700 `#0f766e`; emerald-50 `#ecfdf5` for soft backgrounds/badges; emerald-800 `#115e59` for hover; emerald-300 `#6ee7b7` for dark-code accents.
- **Winner/overlap:** amber/orange `#f59e0b` (amber-500) ring, `#d97706` (amber-600) text/ring hover, amber-50 `#fef3c7` fill.
- **Inactive:** dashed gray `#a1a1aa` (zinc-400), fill `#f4f4f5`/zinc-100 at low opacity, muted text `#71717a` (zinc-500), label “INACTIVE”.
- **Dark code:** `#18181b` (zinc-900) background, `#e4e4e7`/zinc-100 text, syntax accents emerald/amber/zinc-400. Use `#18181b`, not pure black.
- **Text:** zinc-900 headings, zinc-600 body, zinc-500 muted, zinc-400 captions. No default blue (`#2563eb`) in the new design; red `#b91c1c` only for unserviceable/error states.
- **Typography:** Inter for sans (400/500/600/700/800), JetBrains Mono for code, coordinates, pincode IDs, stats, and labels. Hero `text-4xl sm:text-5xl lg:text-6xl`, headings `text-3xl sm:text-4xl`, body `text-base`/`text-lg` zinc-600, tracking-tight on headings, leading-relaxed on body.
- **Layout:** `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8`; sections `py-16 lg:py-24`; sticky nav `h-16`; footer border-t zinc-200 bg-white.
- **Buttons:** primary emerald-700 bg/white text, hover emerald-800, rounded-lg, px-5/py-2.5 or px-6/py-3; secondary white bg/zinc-900 border/zinc-300; ghost text zinc-600. Focus-visible `2px solid #0f766e` with `2px` offset.
- **Icons:** clean inline SVG, `viewBox="0 0 24 24"`, `fill="none"`, `stroke="currentColor"`, `stroke-width="1.75"`, `stroke-linecap="round"`, `stroke-linejoin="round"`. Sizes 20px in cards, 24px in nav/feature slots. No emoji, no icon-font dependency. Use geometric line icons.

### 2.3 Hero “Jammu Seed Preview” — critical fix

**Do not plot all 34 raw circles into a green blob.** The current `index.astro` SVG loops over every active hub and fills each circle at 0.10 opacity, merging into a blob.

Required design:

- A clean **schematic** map card, not a data-dense coverage map. Label it “Schematic — not to scale” near the SVG.
- Show a **small set of clean shapes** (roughly 5–8 total): the large `180001` (r=10 km) plus a few 7 km hubs (`180002`, `180003`, `180005`, `180020`, etc.) and 1–2 inactive dashed shapes (`180004`, `181204`) to demonstrate the inactive style.
- Use thin strokes and low-opacity fills; keep overlaps readable. The winner gets a prominent amber ring (`#f59e0b`, 2–3px, maybe dashed `6,4`) and an amber label: `WINNER 180001 · Jammu HO`.
- Add a compact legend: emerald = active, dashed gray = inactive, amber ring = winner/overlap, small dot = query point.
- Include the four mandatory preset chips: `180001`, `180002`, `180020`, `181204 (inactive)`. Each chip shows the pincode and a short label; inactive chips are visually muted/dashed. Clicking a chip can link to `/playground?preset=...` or simply be a button that opens the playground with that preset (if implemented). At minimum, they must be real, correct presets.
- Include a latency note: `~1 ms median resolve · ~0.4 ms client resolve · no network`.
- Build the SVG in Astro frontmatter from the real config/bundle (precompute `svgMarkup`), render with `set:html`, and cap the number of shapes explicitly. Do not loop all 34 in the template.
- Keep the SVG responsive (`viewBox`, `w-full h-full`, aspect-ratio 5/4 or 4/3), with `role="img"` and an `aria-label` describing “schematic Jammu hub preview; winner 180001.”
- The hero stats badge should be honest: `34 active · 68 cells` for the bundle, with a separate note `43 total roster (9 inactive)` if space allows.
- Use the emerald/amber/gray palette above; no blue, no emoji.

### 2.4 Four-step “How resolution works” cards

Use a 4-column grid on lg, 2 on sm, 1 on mobile. Each card: white, border zinc-200, rounded-xl, p-6, space-y-4. Header: emerald-700 number badge (10×10, rounded-lg, bold) + a small inline SVG icon + title. Body: zinc-600 text-sm. Footer: zinc-500 text-xs mono metadata.

Required copy/concepts:

1. **Point Input** — WGS84 `{lat, lng}`; no geocoding, no IP lookup. Footer: `Input: {lat, lng}`.
2. **GridIndex Prefilter** — one 0.05° cell (~5.5 km); 68 cells; returns candidates only (roughly 5–12). Footer: `Cells: 68`, `Cell size: 0.05°`, `Candidates: pre-filter only`.
3. **shape.contains()** — exact Haversine per candidate; `distance <= radius + 0.001 km`; boundary counts INSIDE. Footer: `Haversine`, `ε = 0.001 km`, `No approximations`.
4. **Overlap Policy** — smaller area wins → lower priority → nearer anchor → lexicographic hubId; amber winner ring. Footer: `1 area asc`, `2 priority asc`, `3 distance asc`, `4 hubId lex`.

Icons: 1 map-pin/plus, 2 grid/layers, 3 target/scan, 4 scales/split. Use inline SVG, not numbers alone (keep the number badge too). The current copy is a good base; replace emoji/no-icon styling and make the “pre-filter only” distinction explicit.

### 2.5 Five domain cards

Titles: **Dark Stores**, **Cab Zones**, **Restaurants**, **Local Services**, **Store Locators**. Each card: white, border, rounded-xl, p-5, space-y-3; inline SVG icon 24px; title zinc-900 semibold; one-line description zinc-600 text-sm. Suggested microcopy:

- Dark Stores — “Grocery, q-commerce delivery zones”
- Cab Zones — “Ride-hailing service areas & pricing”
- Restaurants — “Food delivery coverage & ETAs”
- Local Services — “Plumbers, electricians, technicians”
- Store Locators — “Retail finder with hours & inventory”

Icons: store, cab/steering, utensils/plate, wrench/tool, map-pin/store locator. Remove emoji. Add a small “domain-agnostic” tag or heading note: “Circles, polygons, hexagons — attach any metadata. No domain assumptions in core.” (But note HexagonShape is a stub in the current build; either say “circle/polygon today, hexagon shape type reserved” or correct the docs.)

### 2.6 Playground — split-pane, custom SVG map, inspector

**Layout**

- Header: title “Jammu Playground”, subtitle “Client-side resolution · zero API keys · full 43-hub roster shown, active-only 34 used for resolution”; back link to `/`; responsive.
- Below: `lg:flex` split-pane. Map: `lg:w-2/3`, full height on lg, `h-[55vh]` on mobile (or 55–60vh), min-height 320px. Inspector: `lg:w-1/3`, border-l, overflow-y-auto, bg-white/zinc-50.
- On mobile: map first, inspector below; preserve tap targets and allow scrolling. Do not force a side-by-side layout at narrow widths.

**Map (custom geometric SVG, no Leaflet/OSM raster tiles)**

- Replace Leaflet + `tile.openstreetmap.org` with a custom SVG (or Canvas) map. If Leaflet is retained only for pan/zoom, it must have **no tile layer** and a custom geometric SVG overlay; the simplest compliant approach is a pure SVG/Canvas map with zoom buttons and drag/pan.
- Background: cream/zinc-50 with a square grid (0.05° cells or a fixed pixel grid), subtle lines `#e4e4e7` at 0.5–1px. 68 cells toggleable.
- Projection: use a documented equirectangular projection over Jammu bounds, e.g. `LAT_MIN=32.55, LAT_MAX=32.95, LNG_MIN=74.70, LNG_MAX=75.10` (or `75.05`), with `x = (lng-LNG_MIN)/(LNG_MAX-LNG_MIN)*W`, `y = (LAT_MAX-lat)/(LAT_MAX-LAT_MIN)*H`. For radius pixels, compute pixels-per-km from the shorter axis and optionally apply a `cos(lat)` correction; label “schematic, not survey-accurate.”
- Active hubs: emerald `#0f766e` fill 0.10, stroke 1.5, radius scaled from km; hover increases stroke/opacity.
- Inactive hubs: dashed `#a1a1aa` stroke (e.g., `5,4`), fill zinc-100 at 0.05, reduced opacity; tooltip/label “Inactive — excluded from resolution.” Do not let them win.
- Winner: amber `#f59e0b` ring 3px (optional dash `8,4`) plus a small label `WINNER <id>`; if multiple matches, show `MATCHES (n)` and the winner per policy. Runner-ups can be shown as thin emerald rings or in the trace.
- Query point: a small rose/red `#dc2626` dot with a ring, labeled “You are here”; click on map resolves; drag/pan and zoom buttons (`+`, `−`, `reset`) if feasible; keyboard accessible controls.
- Hover: tooltip with name, ID, active/inactive, radius; click hub selects it in the inspector.
- No default Leaflet tile imagery, no OSM attribution dependency for the visual map. If you keep Leaflet for interactions, remove the tile layer and all default marker-icon hacks; otherwise remove Leaflet imports/CSS entirely.
- Show a legend: active emerald, inactive dashed gray, winner amber ring, query point rose.
- Show a small status line: “Map: schematic · not to scale · no basemap tiles.”

**Inspector panel**

- **Presets:** real Jammu IDs. Mandatory: `180001` Jammu HO, `180002` Talab Tillo SO, `180020` TRIKUTA NAGAR, `181204` Pallanwala (inactive). Use exact coordinates from 1.3. Optional outside-coverage control: Delhi `28.6139, 77.2090` labeled “Outside coverage (Delhi)”, not a Jammu hub. Buttons show name + pincode + coords; inactive is muted/dashed.
- **Manual input:** Latitude and Longitude number inputs (`step="any"`, `inputmode="decimal"`), placeholders `32.7266` / `74.8570`; Validate lat `-90..90`, lng `-180..180`; show inline errors; Resolve button and Enter key; Clear/Reset.
- **Resolution:** build the active-only registry from `/jammu.bundle.json` (34 hubs, 68 cells, version 28985fae). Use `createRegistryFromBundle` or `loadBundle`. Resolve the point; render the core `ResolveResult`.
- **Result display:** `serviceable`, `hubId`, `distanceKm`, `matchedShapes` (core field). If `matchedShapes.length > 1`, derive and label `overlapWinner = hubId` and show “n matches — winner by area/priority/distance/hubId.” Do not claim the API returns these extra fields. Show a dark JSON panel (`#18181b`, zinc-100 text, mono) with a Copy button and a “Copied!” state. Include the exact shape:
  ```json
  {
    "serviceable": true,
    "hubId": "180001",
    "distanceKm": 0,
    "matchedShapes": ["180001"]
  }
  ```
  For unserviceable: `{ "serviceable": false, "matchedShapes": [] }` (core returns no optional keys; UI may show an empty array for clarity, labeled as UI normalization).
- **4-step trace:** Step 1 grid cell (`col,row`, 0.05°), Step 2 candidate IDs from `bundle.grid.cells` (or the index query), Step 3 exact `contains()` matches (`matchedShapes`), Step 4 overlap policy/winner or “No match — unserviceable.” Show counts and IDs; use emerald for matches, amber for winner, red for no match. Do not read private `registry.index.cells` if avoidable; use the public bundle grid or a supported method.
- **Bundle info:** city Jammu, version `28985fae`, generatedAt, cellDeg 0.05, 68 cells, 34 active in the client bundle, 9 inactive from the full roster (43 total), raw vs gzipped note. If you generate a full-roster asset, show 43 total / 34 active / 9 inactive there.
- **Layer toggles:** Show inactive hubs (default on), show grid cells (default off), maybe show winner/overlap highlights. Toggling inactive must not change resolution results.
- **Latency:** display a measured/average resolve time (e.g., `~1 ms median`) and the bundle version; do not claim a fixed 0.4 ms if unmeasured. The hero can say ~0.4 ms client estimate; the playground can show a measured median over a few runs.

**Full-roster data (important)**

The public bundle is active-only (34). To render `181204` and the other 8 inactive hubs, use one of these, in order of preference:

1. Generate `apps/web/public/jammu-full.json` at build time from `packages/cities/generated/jammu.json` using a small Node script inside `apps/web` (e.g., `apps/web/scripts/generate-full-data.mjs`) wired to `predev`/`prebuild`. It should contain the full 43 hub records (`id`, `name`, `shape`, `priority`, `active`) and city/version metadata, but **not** be used as the resolution registry unless inactive entries are excluded/filtered. The active grid for the trace still comes from `jammu.bundle.json`.
2. Or inline the full 43 records in `playground.astro` frontmatter from the config and pass them to the client as a precomputed data island/script constant. Do not interpolate literal raw JSON into markup; use a precomputed string/`JSON.stringify` in frontmatter and a trusted data element.
3. Or, only when the API is running on port 3000, fetch `/api/v1/hubs?includeInactive=true` for the full roster and fall back to the bundle. This reintroduces a server dependency and is not the preferred static path.

Whichever route you choose: **resolution uses the 34-active bundle/registry; rendering/inspection may use the full 43.** If you build a registry from full data, pass `active: false` for inactive and use `registerHub` (not `registerPreindexedHub`), or filter to active before building. `loadBundle` does not filter inactive.

### 2.7 Docs — sticky sidebar, API cards, overlap table, ETL block

- Header with title/back link; sticky desktop sidebar (`lg:w-64`, `sticky top-24`, `h-fit`) with anchors; mobile: horizontal scroll anchors or a collapsible nav; scroll-spy; copy buttons on all code blocks; smooth scroll; emerald active state (not blue).
- Content sections: Quickstart (A npm, B bundle URL, C self-host API), Core API Reference, Shapes, Spatial Index, Hub Registry, Bundle API, ETL CLI, Active/Inactive & Metadata.
- **API cards** for the real endpoints, with method badges, paths, request bodies, success JSON, error/status, and a short note:
  - `POST /api/v1/resolve` — body `{lat,lng,city?}`; 200 `{serviceable, hubId?, distanceKm?, city}`; 400/404; no `matchedHubs`/`overlapWinner`/`metadata`.
  - `GET /api/v1/hubs` — `?includeInactive=true|false`; 200 `{city, count, activeCount, hubs[]}`; default 43, false = 34; 404 unknown city. Explicitly state there is no `/hubs/:id`.
  - `GET /api/v1/bundles/:city` — 200 `CityBundle`, ETag/immutable, 304, 404.
  - `GET /health` — `{status, cities, hubCounts, bundleVersions}`; 43/34 and `28985fae`.
- **Overlap policy table:** columns Order, Rule, Example/notes. Rows: 1 smaller `areaKm2` asc; 2 lower `priority` asc; 3 nearer anchor `distanceKm` asc; 4 lexicographic `hubId` asc. Add a note: boundary counts inside with `EPSILON_KM = 0.001 km`; area is `πr²` for circles; `180001` is larger (r=10) than 7 km hubs, so a containing 7 km hub would beat it on area. The demo winner `180001` is the sole containment at its center.
- **ETL CLI block:** exact commands `npm run etl:jammu:raw`, `npm run etl:jammu:hubs`, `npm run etl:jammu`, `npm run bundle:jammu`, `npm run bundle:all`; flags from the current docs (`--output/-o`, `--cell-deg`, `--source`, `--validate`, `--city`, `--input-dir`, `--output-dir`); adding a city is config/data-driven, no core code changes. Note the frontend only consumes the generated bundle.
- **Data-model callout:** config 43 (34 active + 9 inactive) vs bundle 34 active/68 cells/version `28985fae`; `buildBundle` serializes active only; `GET /api/v1/hubs` defaults to 43; `includeInactive=false` gives 34; inactive never wins resolution.
- Correct the `core-api.txt` comments (EARTH_RADIUS_KM 6371, `expandBbox(bbox, point)`, `cellIndex(coord, cellSize)`, `Shape.areaKm2()`, `overlapPolicy` is a function). Document HexagonShape as a stub/not MVP-functional or remove the functional claim.
- Keep the `?raw` + `set:html` snippet pattern. Do not inline raw JSON/code in the Astro template. Use `#18181b` code blocks, emerald accents, and the same spacing/typography as the home page.

---

## 3. Page-by-page requirements

### 3.1 `BaseLayout.astro`

- Keep the semantic structure: skip link (recommended), sticky header, nav, `<main class="flex-1">`, footer.
- Add `apps/web/public/favicon.svg` and keep the href; ensure no 404.
- Unify colors to emerald (replace any new blue usage); keep cream background, grid pattern, focus ring, Inter/JetBrains Mono.
- Mobile menu: accessible button with `aria-expanded`, `aria-controls`, closes on link click/escape, `md:hidden`; do not rely only on a div toggle.
- Footer: “Demo seeded with Jammu India Post pincode data”, link to `/playground`, MIT/core package line.
- Keep the scroll-spy but simplify/robustify; avoid highlighting anchors that don't exist (`#algorithm`, `#bundle` exist on home; `/docs` and `/playground` are routes).
- Global styles: `bg-grid-pattern`, fonts, focus-visible, smooth scroll, `pre` positioning. Ensure code blocks are dark `#18181b`, not zinc-950-only inconsistency.

### 3.2 `index.astro`

Sections, in order:

1. **Hero** — two columns on lg (copy left, sticky preview card right), stacked on mobile. Pills: “Pure TypeScript · Zero dependencies”, “~20 KB CDN bundle · ~1 ms lookup”. H1: “Deterministic hub serviceability in ~1ms, with zero server calls.” Paragraph mentioning `registry.resolve({lat, lng})`, no API keys/backend/network latency. Install box: `npm install @hubspot-geo/core` with copy button. Primary CTA: “Test Jammu bundle live →” to `/playground`.
   - Right card: “Jammu Seed Preview” + badge `34 active · 68 cells` (and `43 roster / 9 inactive` if space). Critical schematic per 2.3. Preset chips for the four mandatory real IDs. Latency note. “Full playground →” link.
   - Fix: no 34-circle blob, no emoji, no incorrect response fields, correct real presets, `181204` marked inactive.
2. **How resolution works** — 4 cards per 2.4, with the full policy and “index pre-filters, `shape.contains()` decides” emphasis.
3. **Quickstart** — dark code window with tabs “TypeScript (CDN Bundle)” and “Precompute CLI”. Precompute strings/snippets. TS example uses `loadBundleFromUrl('/jammu.bundle.json')`, `registry.resolve({lat,lng})`, and shows the real core result fields (`serviceable`, `hubId`, `distanceKm`, `matchedShapes`), optionally noting `overlapWinner` is a UI derivation when `matchedShapes.length > 1`. CLI snippet: exact ETL/bundle commands, output `packages/cities/generated/jammu.bundle.json`, `34 active hubs, 68 grid cells, ~20 KB gzipped`. Tabs need keyboard support (arrow keys/roving tabindex) and correct `aria-selected`/`aria-controls`.
4. **20KB on the CDN / 0ms wait** — copy + stats grid: ~20 KB gzipped, ~1 ms median, 34 active, 9 inactive, 68 cells, MIT. Clarify raw bundle is 30,219 bytes and the claim is compressed. Mention the bundle is active-only; the full roster is 43. CTA to playground.
5. **A hub is just geometry** — 5 domain cards per 2.5, inline SVG, no emoji. Note circles/polygons in MVP; hexagon shape type is a stub/reserved (correct the docs/claims).
6. **Self-hosted REST API** — two columns: copy explaining `packages/api`, `POST /api/v1/resolve`, `GET /api/v1/hubs`, deploy targets (Cloudflare Workers, Fly.io, Railway, VM); dark code card with a **real** curl request and the actual 200 response shape (`serviceable`, `hubId`, `distanceKm`, `city`), plus a note on 400/404. Do not show `matchedHubs`, `overlapWinner`, or `metadata` as API fields. If you want to show overlap behavior, label it “core `matchedShapes` / UI derivation” separately. CTA “Try live in Jammu Playground”.
7. Footer is handled by BaseLayout.

### 3.3 `playground.astro`

Implement per 2.6: split-pane, custom SVG/Canvas map (no OSM tiles), full-roster rendering with active-only resolution, four mandatory presets, corrected `181204`, validated lat/lng, 4-step trace, dark JSON with copy, layer toggles, bundle info/version/latency, legend, responsive, accessible controls, no console errors, no 404s, no private-field reliance. Fix the result mapping to `matchedShapes` and derive `overlapWinner` for display. Fix the bundle stats to 34 active / 9 inactive (43 total) using the full roster or an explicit note. Remove or clearly label the Delhi negative control. Ensure clicking inactive hubs never produces a winner; show “Inactive — not eligible” if selected.

### 3.4 `docs.astro`

Implement per 2.7: sticky sidebar, mobile nav, API cards for the four real endpoints (including `/health` and `/bundles/:city`), overlap policy table, ETL CLI block, data-model callout, corrected core API snippet, HexagonShape stub disclosure, emerald theme, dark code blocks, copy buttons, scroll-spy, responsive. Preserve the `.txt?raw` imports and `set:html`. Add new `.txt` snippets only if needed; do not inline raw code in the template.

### 3.5 Shared/components

- `CodeBlock.astro` exists but is unused by the pages. You may use it or keep inline `<pre><code>`; if used, note it currently does `set:html={codeContent}` and adds a copy button. Ensure it does not introduce JSX or raw JSON. Prefer consistent code styling across pages.
- `content/docs/*.txt` are the snippet sources. Correct inaccurate snippets (`core-api.txt`, `hexagon-shape.txt` context) as part of docs polish.
- `apps/web/README.md`: correct `npm run dev:web` to `npm run dev --workspace=apps/web` or `cd apps/web && npm run dev`; update the tech stack from “Leaflet + OSM tiles” to “custom SVG/Canvas geometric map (no raster tiles)”; note the 43/34 data model and the real API response fields; keep deployment instructions accurate (`npm run build:web`, `apps/web/dist`).

---

## 4. Data/state rules for the frontend

1. **Single source of truth:** `packages/cities/generated/jammu.json` for the full 43 and build-time stats; `apps/web/public/jammu.bundle.json` for the 34-active client bundle. Read them at build time where possible; fetch the bundle client-side for the playground/zero-dependency path.
2. **Active vs inactive:** active = included in the 34-hub bundle and eligible to resolve; inactive = dashed gray, shown for reference, never eligible, never returned as a winner. The 9 inactive IDs are listed in 1.3. `181204` is inactive.
3. **Resolution path:** build the registry from the active-only bundle (or from full data with inactive skipped via `registerHub`/`active:false`). Do not use `loadBundle` on a full 43 bundle and assume inactive are filtered; `loadBundle` uses `registerPreindexedHub` without an active check. The grid only pre-filters; final decisions use `shape.contains()`.
4. **Winner policy:** smaller `areaKm2` wins; if equal, lower `priority`; if equal, nearer anchor `distanceKm`; if equal, lexicographic `hubId`. Boundary is inside with `EPSILON_KM = 0.001 km`. For circles, `areaKm2 = πr²`; `180001` (r=10) is larger than 7 km hubs, so a containing 7 km hub would win an overlap. The hero’s `180001` winner is the sole containment at its center, not a “largest hub wins” case.
5. **Distance:** `distanceKm` is point-to-anchor (center for circles), not point-to-edge. Label it accurately in the UI/docs.
6. **No mock data:** real IDs only. No `hub_jammu_*`, no synthetic coordinates, no `resolveServiceability`, no port 8080. No third-party reverse geocoding. No network calls in unit tests.
7. **No raw JSON/code interpolation:** precompute snippets/SVG in frontmatter; use `set:html` only for trusted build-time strings; escape/avoid user input in HTML. Keep `docs.astro` on `.txt?raw`.
8. **Deterministic UI:** same data/version yields same markup/stats; no timestamps rendered as “now” unless from `generatedAt`; no random animations that change content; respect `prefers-reduced-motion`.
9. **Build-time assertions (recommended):** in `index.astro` frontmatter, assert `jammuConfig.hubs.length === 43`, active count 34, inactive count 9, bundle hubs 34, cells 68, version `28985fae`; throw a clear build error if the data changes unexpectedly (or update intentionally). This prevents stale hardcoded stats. Do not modify packages to add these assertions.

---

## 5. Verification and acceptance

### Commands (from repo root)

```bash
# Frontend production build (must pass)
npm run build:web

# Full test suite (baseline: 127 tests must stay green)
npm run test

# Optional typecheck
npm run typecheck
# or, for Astro-specific checks:
cd apps/web && npm run typecheck

# Dev server (frontend, port 4321)
npm run dev --workspace=apps/web
# or: cd apps/web && npm run dev

# Optional API (port 3000), for API-shape checks only
npx tsx packages/api/src/server.ts
```

Do not use port 8080. Do not run or require a dev script named `dev:web` (it does not exist).

### Visual/manual check

- Run `npm run build:web`, then `npm run dev --workspace=apps/web`, open `http://localhost:4321`.
- Check `/`, `/playground`, `/docs` at desktop (1440×900) and mobile (390×844). Use vision to compare against `design/homepage-dekstop.png`, `design/homepage-mobile.png`, `design/playground-dekstop.png`.
- Hero: no green blob; clean schematic; few shapes; amber winner ring; `181204` dashed/inactive; four real pincode chips; latency note; no overflow.
- Playground: no OSM/tile network requests (DevTools Network); custom grid map; active emerald, inactive dashed gray, winner amber; presets correct (especially `181204` at `32.8403333, 74.4666667`, inactive); trace shows cell → candidates → matches → winner/no match; JSON shows `matchedShapes` (not `matchedHubs`/`overlapWinner` from core; any `overlapWinner` must be labeled UI-derived); copy works; toggles do not change resolution; unserviceable point shows clear no-match.
- Docs: sticky sidebar, scroll-spy, API cards with real shapes, overlap table, ETL block, data-model callout, corrected Hexagon/core notes, no blue theme, dark `#18181b` code blocks, no esbuild errors.
- Console: no errors/warnings from missing favicon, missing assets, private-field access, or failed fetches. Network: only local assets/`/jammu.bundle.json` (and optional `/jammu-full.json`); no tile/weather/geocode requests.
- Mobile: nav menu works, hero stacks, playground map/inspector usable, docs sidebar usable, tap targets ≥44px, no horizontal scroll, text readable.
- Accessibility: keyboard tabs/buttons/inputs, focus visible, aria labels/expanded, color contrast, reduced motion, no emoji as sole labels.

### Acceptance checklist

- [ ] Only `apps/web/**` changed (plus no package/test changes).
- [ ] `npm run build:web` passes.
- [ ] `npm run test` reports the baseline 127 tests green (report actual count if it differs; do not skip).
- [ ] Hero is a clean schematic, not a 34-circle blob; amber winner; dashed inactive; four mandatory real presets; latency note.
- [ ] Four-step cards and five domain cards use inline SVG icons and clean microcopy; no emoji.
- [ ] Playground uses a custom geometric SVG/Canvas map with no raster tile look; active/inactive/winner styling; split-pane responsive; inspector presets/lat-lng/trace/dark JSON.
- [ ] Playground uses `matchedShapes`; any overlap winner is derived UI, not a fake API field.
- [ ] Docs has sticky sidebar, API cards for real endpoints, overlap policy table, ETL CLI block, data-model callout, corrected Hexagon/core notes.
- [ ] No mock IDs, no `resolveServiceability`, no port 8080, no third-party geocoding.
- [ ] No raw JSON/code interpolation in Astro templates; `docs.astro` still uses `.txt?raw` + `set:html`; no JSX/`className`/template TS annotations.
- [ ] Favicon exists; no 404s; no console errors.
- [ ] Mobile responsive and keyboard/accessibility checks pass.
- [ ] README corrected for the real dev command and map stack.

### Reporting format for Antigravity

Final response should include: files changed, phase summary, exact commands run, test result (pass/fail and count), build result, visual-check notes (including any deviations from the Stitch images), and any out-of-scope package issue that required a stop. Do not claim success if the build/tests fail or if the hero still plots all 34 circles.

---

## 6. Non-goals and stop conditions

- Do not refactor or “fix” `packages/core`, `packages/api`, `packages/cities`, or `packages/data-pipeline`.
- Do not change the API contract, response shapes, ports, or data files.
- Do not add a backend, database, geocoding service, or map tile dependency.
- Do not introduce JSX/React/Vue or a component framework in `apps/web`.
- Do not add tests under `packages/**`; if you add web tests, keep the existing 127 green and report the new total explicitly.
- If a package bug blocks the required UI (e.g., a needed core export or shape behavior), stop, document the exact reproduction, and ask for a separate package change. Do not monkey-patch packages from the frontend.
