import type { BBox, HubId, Point, Shape } from './types';
import { EPSILON_KM, haversineDistance, overlapPolicy } from './geo-utils';
import { GridIndex, SpatialIndex } from './spatial-index';

export interface ResolveResult {
  serviceable: boolean;
  hubId?: HubId;
  distanceKm?: number;
  matchedShapes?: HubId[];
}

interface RegisteredHub {
  shape: Shape;
  anchor: Point;
  priority: number;
}

export class HubRegistry {
  private hubs = new Map<HubId, RegisteredHub>();
  private readonly index: SpatialIndex;

  constructor(
    config: {
      hubs: Array<{ id: HubId; shape: Shape; anchor?: Point; priority?: number; active?: boolean }>;
    },
    index: SpatialIndex
  ) {
    this.index = index;
    for (const hub of config.hubs) {
      this.registerHub({
        id: hub.id,
        shape: hub.shape,
        anchor: hub.anchor,
        priority: hub.priority,
        active: hub.active,
      });
    }
  }

  registerHub(hub: {
    id: HubId;
    shape: Shape;
    anchor?: Point;
    priority?: number;
    active?: boolean;
  }): void {
    // Inactive hubs are never indexed and never match a resolve query.
    if (hub.active === false) return;
    const anchor = hub.anchor ?? this.defaultAnchor(hub.shape);
    this.hubs.set(hub.id, { shape: hub.shape, anchor, priority: hub.priority ?? 0 });
    this.index.insert(hub.id, hub.shape);
  }

  /** Register a hub whose shape is already present in the index (no re-indexing). */
  registerPreindexedHub(hub: {
    id: HubId;
    shape: Shape;
    anchor: Point;
    priority: number;
  }): void {
    this.hubs.set(hub.id, { shape: hub.shape, anchor: hub.anchor, priority: hub.priority });
  }

  private defaultAnchor(shape: Shape): Point {
    const s = shape as { center?: Point; geojson?: { coordinates: number[][][] } };
    if (s.center) return s.center;
    if (s.geojson?.coordinates?.[0]?.[0]) {
      const ring = s.geojson.coordinates[0];
      const lat = ring.reduce((sum, c) => sum + c[1], 0) / ring.length;
      const lng = ring.reduce((sum, c) => sum + c[0], 0) / ring.length;
      return { lat, lng };
    }
    return { lat: 0, lng: 0 };
  }

  resolve(point: Point): ResolveResult {
    const degEps = EPSILON_KM / 111;
    const pointBbox: BBox = {
      minLat: point.lat - degEps,
      maxLat: point.lat + degEps,
      minLng: point.lng - degEps,
      maxLng: point.lng + degEps,
    };
    const candidates = this.index.query(pointBbox);
    const matches: {
      hubId: HubId;
      areaKm2: number;
      priority: number;
      distanceKm: number;
    }[] = [];
    for (const hubId of candidates) {
      const hub = this.hubs.get(hubId);
      if (!hub) continue;
      if (hub.shape.contains(point)) {
        const distanceKm = haversineDistance(point, hub.anchor);
        matches.push({ hubId, areaKm2: hub.shape.areaKm2(), priority: hub.priority, distanceKm });
      }
    }
    if (matches.length === 0) {
      return { serviceable: false };
    }
    let winner = matches[0];
    for (let i = 1; i < matches.length; i++) {
      if (overlapPolicy(matches[i], winner) === 'a') {
        winner = matches[i];
      }
    }
    return {
      serviceable: true,
      hubId: winner.hubId,
      distanceKm: winner.distanceKm,
      matchedShapes: matches.map((m) => m.hubId),
    };
  }

  getHub(hubId: HubId): RegisteredHub | undefined {
    return this.hubs.get(hubId);
  }

  listHubs(): HubId[] {
    return Array.from(this.hubs.keys());
  }

  removeHub(hubId: HubId): void {
    this.hubs.delete(hubId);
    this.index.remove(hubId);
  }
}
