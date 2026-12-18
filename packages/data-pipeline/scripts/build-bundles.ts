import fs from 'fs';
import path from 'path';
import {
  buildBundle,
  shapeFromBundle,
  type BundleInputHub,
} from '@votax572002/hubspot-geo-core';
import { loadCityConfig } from '@hubspot-geo/cities';

const ROOT = path.resolve(process.cwd(), 'packages');
const CONFIG_PATH = path.join(ROOT, 'cities/generated/jammu.json');
const OUT_PATH = path.join(ROOT, 'cities/generated/jammu.bundle.json');

function hubToBundleInput(h: {
  id: string;
  name?: string;
  shape: {
    type: string;
    center?: { lat: number; lng: number };
    radiusKm?: number;
    geojson?: { type: string; coordinates: number[][][] };
  };
  priority: number;
  active?: boolean;
}): BundleInputHub {
  return {
    id: h.id,
    name: h.name,
    shape: shapeFromBundle({
      type: h.shape.type as any,
      ...(h.shape.type === 'circle' || h.shape.type === 'hexagon'
        ? { center: h.shape.center!, radiusKm: h.shape.radiusKm! }
        : { geojson: h.shape.geojson! }),
    }),
    priority: h.priority,
    active: h.active,
  };
}

function runBuildBundles(): void {
  const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const config = loadCityConfig(raw);

  const hubs: BundleInputHub[] = config.hubs.map(hubToBundleInput);
  const bundle = buildBundle(config.city, hubs);

  const activeCount = bundle.hubs.filter((h) => h.active !== false).length;
  const cellCount = Object.keys(bundle.grid.cells).length;

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(bundle, null, 2) + '\n');

  console.log('bundle city:', bundle.city);
  console.log('bundle version:', bundle.version);
  console.log('total hubs:', bundle.hubs.length);
  console.log('active hubs:', activeCount);
  console.log('grid cells:', cellCount);
  console.log('bundle written to:', OUT_PATH);
}

if (import.meta.main) {
  runBuildBundles();
}
