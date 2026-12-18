# hubspot-geo

Open-source, library-first hub-spot serviceability. Framework-agnostic, zero SaaS, no API keys required.

## What is this

A TypeScript geospatial serviceability library for "which hub serves this location?" queries — like Blinkit dark-store selection, cab zones, restaurant delivery areas, or any hub/zone geometry.

You bring your own hubs and your own DB/storage. We provide the core library (pure TypeScript, no runtime deps), an optional precomputed bundle format for client/edge resolution (~1ms, no server round-trip), and an optional self-hosted Fastify API wrapper.

No hosted control plane. No multi-tenant backend. No Supabase. No API keys.

## Architecture

Three clean layers:

1. **Shape** — `CircleShape`, `PolygonShape`, `HexagonShape`. Each implements `contains(point)`, `bbox()`, `areaKm2()`.
2. **SpatialIndex** — `GridIndex` (H3 later). Pre-filters candidates by bounding box only.
3. **HubRegistry** — `resolve(point)`. Final decision always via `shape.contains()`.

Overlap policy (deterministic): smaller area → lower priority number → nearer distance → lower `hubId`.

Inactive hubs (`active: false`) are never indexed and never match.

## Quickstart A — Library (bring your own hubs)

```ts
import { CircleShape, GridIndex, HubRegistry } from '@votax572002/hubspot-geo-core';

const hubs = [
  { id: 'hub-a', shape: new CircleShape({ lat: 32.7266, lng: 74.8610 }, 10), priority: 1, active: true },
];

const registry = new HubRegistry({ hubs }, new GridIndex(0.05));
const res = registry.resolve({ lat: 32.7266, lng: 74.8570 });
// { serviceable: true, hubId: 'hub-a', distanceKm: 1.71, matchedShapes: [...] }
```

## Quickstart B — Precomputed bundle (client / edge)

Server-side (build once):

```bash
npm run bundle:jammu   # → packages/cities/generated/jammu.bundle.json (~20KB)
```

Client-side (load from CDN, resolve locally):

```ts
import { loadBundleFromUrl } from '@votax572002/hubspot-geo-core';

const { registry, version } = await loadBundleFromUrl(
  'https://cdn.example.com/jammu.bundle.json'
);
const res = registry.resolve({ lat: 32.7266, lng: 74.8570 });
// ~1ms, no server round-trip
```

## Quickstart C — Optional self-hosted API

```bash
npm run dev:api   # Fastify on http://localhost:3000
```

Endpoints:

- `GET /health` → `{ status, cities, hubCounts, bundleVersions }`
- `GET /api/v1/hubs?city=jammu` → hub list with counts
- `GET /api/v1/bundles/jammu` → precomputed bundle (ETag, cacheable)
- `POST /api/v1/resolve` → `{ serviceable, hubId?, distanceKm?, city }`

## Active / inactive hubs

Mark hubs `active: false` for areas outside your current service scope (e.g., district hubs kept for later expansion). Inactive hubs never match a resolve query.

## Data licensing

- Code: MIT
- India Post Pincode data: GODL-India (attribution required)
- OSM data (if used later): ODbL

## Packages

| Package | Purpose |
|---------|---------|
| `@votax572002/hubspot-geo-core` | Core library — shapes, grid index, registry, bundles |
| `@hubspot-geo/api` | Optional Fastify REST wrapper |
| `@hubspot-geo/adapters` | HubSource adapters (e.g., JSON file source) |
| `@hubspot-geo/data-pipeline` | ETL: India Post CSV → city config → bundle |

## Self-host API (Docker, optional)

Build and run the Fastify API on port 3000. No external DB required.

```bash
docker compose up --build
# then: curl http://localhost:3000/health
```

Or without Docker:

```bash
npm run dev:api
```

## Install from npm

The core library is published to npm under your scope:

```bash
npm install @votax572002/hubspot-geo-core
```

npm: https://www.npmjs.com/package/@votax572002/hubspot-geo-core

## Commands (repo root)

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest
npm run etl:jammu   # generate jammu.json
npm run bundle:jammu # generate jammu.bundle.json
npm run dev:api     # start API on port 3000
npm run build       # (in packages/core) build dist
```
