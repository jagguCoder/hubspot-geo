import { describe, it, expect } from 'vitest';
import { buildApp } from '../src/index';
import { readFileSync } from 'fs';
import { join } from 'path';
import { loadCityConfig } from '@hubspot-geo/cities';
import { buildBundle, loadBundle } from '@votax572002/hubspot-geo-core';

const JAMMU_CONFIG = loadCityConfig(
  JSON.parse(readFileSync(join(process.cwd(), 'packages/cities/generated/jammu.json'), 'utf8'))
);

const activeHubs = JAMMU_CONFIG.hubs.filter((h) => h.active !== false);
const inactiveHubs = JAMMU_CONFIG.hubs.filter((h) => h.active === false);

// Pick an isolated inactive hub (far from any active hub) so its center is unserviceable.
const INACTIVE_HUB = inactiveHubs.find((h) => h.id === '181204') ?? inactiveHubs[0];

function circleEdgeLat(centerLat: number, radiusKm: number): number {
  return centerLat + radiusKm / 111;
}

async function resolve(app: Awaited<ReturnType<typeof buildApp>>, body: Record<string, unknown>) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/resolve',
    headers: { 'content-type': 'application/json' },
    body,
  });
}

describe('GET /health', () => {
  it('returns ok with jammu city and hub counts', async () => {
    const app = buildApp();
    try {
      const res = await app.inject({ method: 'GET', url: '/health' });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { status: string; cities: string[]; hubCounts: Record<string, { total: number; active: number }> };
      expect(body.status).toBe('ok');
      expect(body.cities).toContain('jammu');
      expect(body.hubCounts.jammu).toEqual({ total: 43, active: 34 });
    } finally {
      await app.close();
    }
  });
});

describe('GET /api/v1/hubs', () => {
  it('returns all hubs with count and activeCount for jammu', async () => {
    const app = buildApp();
    try {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/hubs?city=jammu',
      });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { city: string; count: number; activeCount: number; hubs: Array<{ id: string; active: boolean }> };
      expect(body.city).toBe('jammu');
      expect(body.count).toBe(43);
      expect(body.activeCount).toBe(34);
      expect(body.hubs).toHaveLength(43);
    } finally {
      await app.close();
    }
  });

  it('returns 404 for unknown city', async () => {
    const app = buildApp();
    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/hubs?city=delhi' });
      expect(res.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});

describe('POST /api/v1/resolve', () => {
  it('active hub center -> serviceable true, correct hubId, distanceKm ~0', async () => {
    const app = buildApp();
    try {
      const hub = activeHubs.find((h) => h.id === '180002') ?? activeHubs[0];
      const center = hub.shape.type === 'circle' ? hub.shape.center : { lat: 32.7266, lng: 74.861 };
      const res = await resolve(app, { lat: center.lat, lng: center.lng });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { serviceable: boolean; hubId?: string; distanceKm?: number; city: string };
      expect(body.serviceable).toBe(true);
      expect(body.hubId).toBe(hub.id);
      expect(body.distanceKm).toBeCloseTo(0, 4);
      expect(body.city).toBe('jammu');
    } finally {
      await app.close();
    }
  });

  it('Jammu center (32.7266, 74.8570) -> serviceable true', async () => {
    const app = buildApp();
    try {
      const res = await resolve(app, { lat: 32.7266, lng: 74.8570 });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { serviceable: boolean; hubId?: string };
      expect(body.serviceable).toBe(true);
      expect(body.hubId).toBeDefined();
    } finally {
      await app.close();
    }
  });

  it('inactive hub center -> serviceable false', async () => {
    const app = buildApp();
    try {
      const center =
        INACTIVE_HUB.shape.type === 'circle' || INACTIVE_HUB.shape.type === 'hexagon'
          ? INACTIVE_HUB.shape.center
          : { lat: 32.7266, lng: 74.861 };
      const res = await resolve(app, { lat: center.lat, lng: center.lng });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { serviceable: boolean; hubId?: string };
      expect(body.serviceable).toBe(false);
      expect(body.hubId).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it('far point (Delhi 28.6, 77.2) -> serviceable false', async () => {
    const app = buildApp();
    try {
      const res = await resolve(app, { lat: 28.6, lng: 77.2 });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { serviceable: boolean };
      expect(body.serviceable).toBe(false);
    } finally {
      await app.close();
    }
  });

  it('exact circle edge of an active hub -> serviceable true (epsilon rule)', async () => {
    const app = buildApp();
    try {
      const hub = activeHubs.find((h) => h.id === '180002') ?? activeHubs[0];
      if (hub.shape.type !== 'circle') throw new Error('expected circle');
      const edgeLat = circleEdgeLat(hub.shape.center.lat, hub.shape.radiusKm);
      const res = await resolve(app, { lat: edgeLat, lng: hub.shape.center.lng });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { serviceable: boolean; distanceKm?: number };
      expect(body.serviceable).toBe(true);
      expect(body.distanceKm).toBeLessThanOrEqual(hub.shape.radiusKm + 0.001);
    } finally {
      await app.close();
    }
  });

  it('overlap: point inside SO (7km) and HO (10km) -> SO wins by smaller area', async () => {
    const app = buildApp();
    try {
      // SO 180002 center lies inside HO 180001 (radius 10). SO has smaller area -> wins.
      const so = activeHubs.find((h) => h.id === '180002') ?? activeHubs[0];
      const center = so.shape.type === 'circle' ? so.shape.center : { lat: 32.7226, lng: 74.8376 };
      const res = await resolve(app, { lat: center.lat, lng: center.lng });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { serviceable: boolean; hubId?: string };
      expect(body.serviceable).toBe(true);
      expect(body.hubId).toBe('180002');
    } finally {
      await app.close();
    }
  });

  it('overlap: point inside two equal-area/priority hubs -> nearer one wins', async () => {
    const app = buildApp();
    try {
      // Midpoint-ish between 180002 Talab Tillo SO and 180003 Jammu Cantt SO, nearer to 180002.
      const res = await resolve(app, { lat: 32.715, lng: 74.836 });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { serviceable: boolean; hubId?: string; distanceKm?: number };
      expect(body.serviceable).toBe(true);
      expect(body.hubId).toBe('180002');
      expect(body.distanceKm).toBeLessThan(7);
    } finally {
      await app.close();
    }
  });

  it('missing lat -> 400', async () => {
    const app = buildApp();
    try {
      const res = await resolve(app, { lng: 74.8 });
      expect(res.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it('lat out of range (95) -> 400', async () => {
    const app = buildApp();
    try {
      const res = await resolve(app, { lat: 95, lng: 74.8 });
      expect(res.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it('malformed JSON -> 400', async () => {
    const app = buildApp();
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/resolve',
        headers: { 'content-type': 'application/json' },
        body: 'not-json',
      });
      expect(res.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it('unknown city -> 404', async () => {
    const app = buildApp();
    try {
      const res = await resolve(app, { lat: 32.7266, lng: 74.861, city: 'delhi' });
      expect(res.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});

describe('GET /api/v1/bundles/:city', () => {
  it('returns bundle with ETag and cache headers', async () => {
    const app = buildApp();
    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/bundles/jammu' });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { city: string; version: string; hubs: unknown[]; grid: unknown };
      expect(body.city).toBe('Jammu');
      expect(body.version).toBeDefined();
      expect(Array.isArray(body.hubs)).toBe(true);
      expect(body.grid).toBeDefined();
      expect(res.headers['etag']).toBeDefined();
      expect(res.headers['cache-control']).toContain('max-age=31536000');
      expect(res.headers['cache-control']).toContain('immutable');
    } finally {
      await app.close();
    }
  });

  it('If-None-Match returns 304', async () => {
    const app = buildApp();
    try {
      const first = await app.inject({ method: 'GET', url: '/api/v1/bundles/jammu' });
      const etag = first.headers['etag'];
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/bundles/jammu',
        headers: { 'if-none-match': etag as string },
      });
      expect(res.statusCode).toBe(304);
    } finally {
      await app.close();
    }
  });

  it('unknown city returns 404', async () => {
    const app = buildApp();
    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/bundles/delhi' });
      expect(res.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});

describe('Parity: bundle registry vs CityRegistry registry', () => {
  const points = [
    { name: 'Jammu center', lat: 32.7266, lng: 74.8570 },
    { name: 'HO center', lat: 32.6984722, lng: 74.8575833 },
    { name: 'Delhi', lat: 28.6, lng: 77.2 },
  ];

  function loadBundleRegistry() {
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'packages/cities/generated/jammu.json'), 'utf8'));
    const config = loadCityConfig(raw);
    const hubs = config.hubs.map((h: any) => ({
      id: h.id,
      name: h.name,
      shape: h.shape,
      priority: h.priority,
      active: h.active,
    }));
    const bundle = buildBundle('jammu', hubs);
    return loadBundle(bundle);
  }

  it('resolve results match between loadBundle and CityRegistry for sample points', async () => {
    const bundleRegistry = loadBundleRegistry();
    const cityRegistry = buildApp().cityService;

    for (const p of points) {
      const a = bundleRegistry.resolve({ lat: p.lat, lng: p.lng });
      const b = cityRegistry.resolve('jammu', { lat: p.lat, lng: p.lng });
      expect(a.serviceable).toBe(b.serviceable);
      expect(a.hubId).toBe(b.hubId);
      if (a.distanceKm !== undefined && b.distanceKm !== undefined) {
        expect(a.distanceKm).toBeCloseTo(b.distanceKm, 4);
      }
    }
  });

  it('inactive hub center is unserviceable via bundle registry', async () => {
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'packages/cities/generated/jammu.json'), 'utf8'));
    const config = loadCityConfig(raw);
    const hubs = config.hubs.map((h: any) => ({
      id: h.id,
      name: h.name,
      shape: h.shape,
      priority: h.priority,
      active: h.active,
    }));
    const bundle = buildBundle('jammu', hubs);
    const registry = loadBundle(bundle);

    // 184210 Nagrota Gujroo SO is inactive and far outside all active hub coverage.
    const inactive = config.hubs.find((h: any) => h.id === '184210');
    if (!inactive) throw new Error('expected inactive hub 184210');
    const center = (inactive.shape as { type: string; center?: { lat: number; lng: number } }).center!;
    const res = registry.resolve({ lat: center.lat, lng: center.lng });
    expect(res.serviceable).toBe(false);
    expect(res.hubId).toBeUndefined();
  });
});

