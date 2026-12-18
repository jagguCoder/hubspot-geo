# @votax572002/hubspot-geo-core

Pure TypeScript geospatial serviceability library. Zero runtime dependencies. Framework-agnostic — works for dark stores, cabs, restaurants, service areas, or any hub/zone geometry.

## Install

```bash
npm install @votax572002/hubspot-geo-core
```

## Quickstart

```ts
import { CircleShape, GridIndex, HubRegistry, haversineDistance } from '@votax572002/hubspot-geo-core';

const jammu = { lat: 32.7266, lng: 74.8610 };

const hubs = [
  { id: '180001', shape: new CircleShape(jammu, 10), priority: 1, active: true },
  { id: '180002', shape: new CircleShape({ lat: 32.7226, lng: 74.8376 }, 7), priority: 2, active: true },
];

const index = new GridIndex(0.05);
const registry = new HubRegistry({ hubs }, index);

const res = registry.resolve({ lat: 32.7266, lng: 74.8570 });
// { serviceable: true, hubId: '180001', distanceKm: 1.71, matchedShapes: [...] }
```

## Precomputed bundles (client / edge resolve)

Precompute a bundle server-side, then load it client-side for ~1ms local resolve with no server round-trip:

```ts
import { buildBundle, loadBundle, loadBundleFromUrl } from '@votax572002/hubspot-geo-core';

// Server-side: build once
const bundle = buildBundle('jammu', hubs);
// -> { city, version, grid: { cellDeg, cells }, hubs[] }

// Client-side: load from CDN
const { registry, version } = await loadBundleFromUrl('https://cdn.example.com/jammu.bundle.json');
const res = registry.resolve({ lat: 32.7266, lng: 74.8570 });
```

Or from an in-memory bundle object:

```ts
const registry = loadBundle(bundle);
```

## Architecture

- **Shape** (`CircleShape`, `PolygonShape`, `HexagonShape`): `contains(point)`, `bbox()`, `areaKm2()`
- **SpatialIndex** (`GridIndex`): pre-filters candidates by bounding box
- **HubRegistry** (`resolve(point)`): final decision via `shape.contains()`; overlap policy = smaller area → lower priority → nearer distance → lower `hubId`
- Inactive hubs (`active: false`) are never indexed and never match

## Build

```bash
npm run build   # tsc → dist/ (JS + declarations)
```

Zero runtime dependencies. Ships ESM + `dist/*.d.ts` types.
