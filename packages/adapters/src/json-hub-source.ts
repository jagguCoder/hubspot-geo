import fs from 'fs';
import path from 'path';
import {
  HubRecord,
  HubSource,
  shapeFromBundle,
  type BundleShape,
} from '@votax572002/hubspot-geo-core';
import { loadCityConfig, type CityConfig } from '@hubspot-geo/cities';

function hubShapeFromConfig(shape: CityConfig['hubs'][number]['shape']): BundleShape {
  return {
    type: shape.type,
    ...(shape.type === 'circle' || shape.type === 'hexagon'
      ? { center: { lat: shape.center.lat, lng: shape.center.lng }, radiusKm: shape.radiusKm }
      : { geojson: shape.geojson }),
  } as BundleShape;
}

/** HubSource implementation that reads a city JSON config file from disk. */
export class JsonHubSource implements HubSource {
  constructor(private readonly configPath: string) {}

  async loadHubs(cityId: string): Promise<HubRecord[]> {
    const raw = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
    const config = loadCityConfig(raw);

    if (config.city.toLowerCase() !== cityId.toLowerCase()) {
      throw new Error(`Config city "${config.city}" does not match requested cityId "${cityId}"`);
    }

    return config.hubs.map((h) => ({
      id: h.id,
      name: h.name,
      shape: shapeFromBundle(hubShapeFromConfig(h.shape)),
      priority: h.priority,
      active: h.active,
      metadata: { district: undefined, officetype: undefined },
    }));
  }

  /** Load the full validated config (useful for bundle generation). */
  loadConfig(): CityConfig {
    const raw = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
    return loadCityConfig(raw);
  }

  /** Resolve the absolute config path. */
  getConfigPath(): string {
    return path.resolve(this.configPath);
  }
}
