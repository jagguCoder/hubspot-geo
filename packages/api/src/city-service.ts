import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import {
  GridIndex,
  HubRegistry,
  HubRecord,
  HubSource,
  shapeFromBundle,
  type BundleShape,
  type HubId,
  type Point,
} from '@votax572002/hubspot-geo-core';
import { loadCityConfig, type CityConfig } from '@hubspot-geo/cities';

export const ResolveBodySchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  city: z.string().default('jammu'),
});

export type ResolveBody = z.infer<typeof ResolveBodySchema>;

function hubShapeFromPlain(shape: {
  type: string;
  center?: { lat: number; lng: number };
  radiusKm?: number;
  geojson?: { type: string; coordinates: number[][][] };
}): BundleShape {
  return {
    type: shape.type as BundleShape['type'],
    ...(shape.type === 'circle' || shape.type === 'hexagon'
      ? { center: { lat: shape.center!.lat, lng: shape.center!.lng }, radiusKm: shape.radiusKm! }
      : { geojson: shape.geojson! }),
  } as BundleShape;
}

export interface CityEntry {
  cityId: string;
  hubs: HubRecord[];
  hubRegistry: HubRegistry;
  config?: CityConfig;
}

export class CityRegistry {
  private cities = new Map<string, CityEntry>();

  registerCity(cityId: string, config: CityConfig): void {
    const index = new GridIndex(0.05);
    const hubRegistry = new HubRegistry(
      {
        hubs: config.hubs.map((h) => ({
          id: h.id,
          shape: shapeFromBundle(hubShapeFromPlain(h.shape as any)),
          anchor:
            h.shape.type === 'circle' || h.shape.type === 'hexagon'
              ? h.shape.center
              : undefined,
          priority: h.priority,
          active: h.active,
        })),
      },
      index
    );
    const hubs: HubRecord[] = config.hubs.map((h) => ({
      id: h.id,
      name: h.name,
      shape: shapeFromBundle(hubShapeFromPlain(h.shape as any)),
      priority: h.priority,
      active: h.active,
    }));
    this.cities.set(cityId, { cityId, hubs, hubRegistry, config });
  }

  async registerCityFromSourceAsync(cityId: string, source: HubSource): Promise<void> {
    const hubs = await source.loadHubs(cityId);
    const index = new GridIndex(0.05);
    const hubRegistry = new HubRegistry({ hubs: [] }, index);
    for (const hub of hubs) {
      if (hub.active === false) continue;
      const s = hub.shape as {
        type?: string;
        center?: Point;
        geojson?: { coordinates: number[][][] };
      };
      let anchor: Point;
      if (s.center) {
        anchor = s.center;
      } else if (s.geojson?.coordinates?.[0]?.[0]) {
        const ring = s.geojson.coordinates[0];
        anchor = {
          lat: ring.reduce((sum, c) => sum + c[1], 0) / ring.length,
          lng: ring.reduce((sum, c) => sum + c[0], 0) / ring.length,
        };
      } else {
        anchor = { lat: 0, lng: 0 };
      }
      hubRegistry.registerPreindexedHub({
        id: hub.id,
        shape: hub.shape,
        anchor,
        priority: hub.priority,
      });
    }
    this.cities.set(cityId, { cityId, hubs, hubRegistry, config: undefined });
  }

  hasCity(cityId: string): boolean {
    return this.cities.has(cityId);
  }

  resolve(
    cityId: string,
    point: Point
  ): { serviceable: boolean; hubId?: HubId; distanceKm?: number; matchedShapes?: HubId[] } {
    const entry = this.cities.get(cityId);
    if (!entry) {
      throw new Error(`Unknown city: ${cityId}`);
    }
    return entry.hubRegistry.resolve(point);
  }

  listCities(): string[] {
    return Array.from(this.cities.keys());
  }

  getCityConfig(cityId: string): CityConfig | undefined {
    return this.cities.get(cityId)?.config;
  }

  getHubCounts(cityId: string): { total: number; active: number } | undefined {
    const entry = this.cities.get(cityId);
    if (!entry) return undefined;
    const hubs = entry.hubs;
    const active = hubs.filter((h) => h.active !== false).length;
    return { total: hubs.length, active };
  }
}

const JAMMU_CONFIG_PATH = path.join(process.cwd(), 'packages/cities/generated/jammu.json');

export function loadJammuCityRegistry(): CityRegistry {
  const registry = new CityRegistry();
  const raw = JSON.parse(fs.readFileSync(JAMMU_CONFIG_PATH, 'utf8'));
  const config = loadCityConfig(raw);
  registry.registerCity('jammu', config);
  return registry;
}
