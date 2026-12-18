import {
  CircleShape,
  GridIndex,
  HexagonShape,
  HubRegistry,
  PolygonShape,
  type HubId,
  type Point,
  type Shape,
} from './index';
export type BundleCircle = {
  type: 'circle';
  center: { lat: number; lng: number };
  radiusKm: number;
};

export type BundlePolygon = {
  type: 'polygon';
  geojson: { type: 'Polygon'; coordinates: number[][][] };
};

export type BundleHexagon = {
  type: 'hexagon';
  center: { lat: number; lng: number };
  radiusKm: number;
};

export type BundleShape = BundleCircle | BundlePolygon | BundleHexagon;

export type BundleHub = {
  id: string;
  name?: string;
  shape: BundleShape;
  priority: number;
  active?: boolean;
  metadata?: Record<string, unknown>;
};

export type CityBundle = {
  city: string;
  version: string;
  generatedAt: string;
  grid: { cellDeg: number; cells: Record<string, string[]> };
  hubs: BundleHub[];
};

export type BundleInputHub = {
  id: string;
  name?: string;
  shape: Shape;
  priority: number;
  active?: boolean;
};

function serializeShape(shape: Shape): BundleShape {
  const plain = shape as { type?: string; center?: Point; radiusKm?: number; geojson?: { type: string; coordinates: number[][][] } };
  if (plain.type === 'circle' || plain.type === 'hexagon') {
    return {
      type: plain.type as 'circle' | 'hexagon',
      center: { lat: plain.center!.lat, lng: plain.center!.lng },
      radiusKm: plain.radiusKm!,
    };
  }
  if (plain.type === 'polygon') {
    return { type: 'polygon', geojson: plain.geojson as { type: 'Polygon'; coordinates: number[][][] } };
  }
  if (shape instanceof CircleShape) {
    return {
      type: 'circle',
      center: { lat: shape.center.lat, lng: shape.center.lng },
      radiusKm: shape.radiusKm,
    };
  }
  if (shape instanceof HexagonShape) {
    return {
      type: 'hexagon',
      center: { lat: shape.center.lat, lng: shape.center.lng },
      radiusKm: shape.radiusKm,
    };
  }
  if (shape instanceof PolygonShape) {
    return { type: 'polygon', geojson: shape.geojson };
  }
  throw new Error(`Unknown shape type: ${(shape as { constructor: { name: string } }).constructor.name}`);
}

export function shapeFromBundle(shape: BundleShape): Shape {
  if (shape.type === 'circle') {
    return new CircleShape(shape.center, shape.radiusKm);
  }
  if (shape.type === 'hexagon') {
    return new HexagonShape(shape.center, shape.radiusKm);
  }
  return new PolygonShape(shape.geojson);
}

function anchorFromBundle(shape: BundleShape): Point {
  if (shape.type === 'circle' || shape.type === 'hexagon') {
    return { lat: shape.center.lat, lng: shape.center.lng };
  }
  const ring = shape.geojson.coordinates[0] ?? [];
  const lat = ring.reduce((sum, c) => sum + c[1], 0) / ring.length;
  const lng = ring.reduce((sum, c) => sum + c[0], 0) / ring.length;
  return { lat, lng };
}

function stableHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(8, '0');
}

function hubsToJson(hubs: BundleInputHub[]): string {
  const serializable = hubs.map((h) => ({
    id: h.id,
    name: h.name,
    shape: serializeShape(h.shape),
    priority: h.priority,
    active: h.active,
  }));
  serializable.sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify(serializable);
}

export function buildBundle(
  city: string,
  hubs: BundleInputHub[],
  cellDeg = 0.05
): CityBundle {
  const activeHubs = hubs.filter((h) => h.active !== false);
  const hubsJson = hubsToJson(hubs);
  const version = stableHash(hubsJson + '|' + cellDeg);

  const shapes = new Map<HubId, Shape>();
  const cells = new Map<string, string[]>();
  const hubCells = new Map<HubId, string[]>();

  for (const hub of activeHubs) {
    const shape = shapeFromBundle(serializeShape(hub.shape));
    shapes.set(hub.id, shape);
    const bbox = shape.bbox();
    const minCol = Math.floor((bbox.minLng - 1e-9) / cellDeg);
    const maxCol = Math.floor((bbox.maxLng + 1e-9) / cellDeg);
    const minRow = Math.floor((bbox.minLat - 1e-9) / cellDeg);
    const maxRow = Math.floor((bbox.maxLat + 1e-9) / cellDeg);
    const keys: string[] = [];
    for (let col = minCol; col <= maxCol; col++) {
      for (let row = minRow; row <= maxRow; row++) {
        const key = `${col},${row}`;
        keys.push(key);
        const existing = cells.get(key) ?? [];
        cells.set(key, [...existing, hub.id]);
      }
    }
    hubCells.set(hub.id, keys);
  }

  const grid = {
    cellDeg,
    cells: Object.fromEntries(
      [...cells.entries()].map(([k, v]) => [k, v.slice().sort()])
    ),
  };

  const bundle: CityBundle = {
    city,
    version,
    generatedAt: new Date().toISOString(),
    grid,
    hubs: activeHubs.map((h) => ({
      id: h.id,
      name: h.name,
      shape: serializeShape(h.shape),
      priority: h.priority,
      active: h.active,
    })),
  };

  return bundle;
}

export function loadBundle(bundle: CityBundle): HubRegistry {
  const shapes = new Map<HubId, Shape>();
  const hubs = new Map<HubId, { shape: Shape; anchor: Point; priority: number }>();

  for (const hub of bundle.hubs) {
    const shape = shapeFromBundle(hub.shape);
    shapes.set(hub.id, shape);
    hubs.set(hub.id, {
      shape,
      anchor: anchorFromBundle(hub.shape),
      priority: hub.priority,
    });
  }

  const index = GridIndex.fromPrecomputed(bundle.grid.cellDeg, bundle.grid.cells, shapes);

  const registry = new HubRegistry({ hubs: [] }, index);
  for (const hub of bundle.hubs) {
    registry.registerPreindexedHub({
      id: hub.id,
      shape: shapes.get(hub.id)!,
      anchor: anchorFromBundle(hub.shape),
      priority: hub.priority,
    });
  }
  return registry;
}

/** Create a HubRegistry from a precomputed CityBundle (convenience alias for loadBundle). */
export function createRegistryFromBundle(bundle: CityBundle): HubRegistry {
  return loadBundle(bundle);
}

/** Load a CityBundle from a URL using fetch (browser/Node-safe, no fs). Returns { registry, version }. */
export async function loadBundleFromUrl(
  url: string,
  fetchImpl?: typeof fetch
): Promise<{ registry: HubRegistry; version: string }> {
  const fetchFn = fetchImpl ?? fetch;
  const res = await fetchFn(url);
  if (!res.ok) {
    throw new Error(`Failed to load bundle from ${url}: ${res.status} ${res.statusText}`);
  }
  const bundle = (await res.json()) as CityBundle;
  return { registry: loadBundle(bundle), version: bundle.version };
}
