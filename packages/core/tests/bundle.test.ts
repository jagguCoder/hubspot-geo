import { describe, it, expect } from 'vitest';
import {
  CircleShape,
  buildBundle,
  loadBundle,
  GridIndex,
  type BundleInputHub,
} from '../src/index';

const hubs: BundleInputHub[] = [
  { id: 'h1', name: 'Hub 1', priority: 1, active: true, shape: new CircleShape({ lat: 32.7266, lng: 74.8610 }, 5) },
  { id: 'h2', name: 'Hub 2', priority: 2, active: false, shape: new CircleShape({ lat: 33.0, lng: 75.0 }, 5) },
  { id: 'h3', name: 'Hub 3', priority: 3, active: true, shape: new CircleShape({ lat: 32.55, lng: 74.70 }, 7) },
];

describe('buildBundle', () => {
  it('deterministic version for same input', () => {
    const a = buildBundle('Jammu', hubs);
    const b = buildBundle('Jammu', hubs);
    expect(a.version).toBe(b.version);
    expect(a.version.length).toBeGreaterThan(0);
  });

  it('version changes when hubs change', () => {
    const a = buildBundle('Jammu', hubs);
    const b = buildBundle('Jammu', [...hubs, { id: 'h4', name: 'Hub 4', priority: 1, active: true, shape: new CircleShape({ lat: 32.7, lng: 74.8 }, 5) }]);
    expect(a.version).not.toBe(b.version);
  });

  it('grid cells > 0 and only active hubs indexed', () => {
    const b = buildBundle('Jammu', hubs);
    expect(Object.keys(b.grid.cells).length).toBeGreaterThan(0);
    // h2 (inactive) must not appear in any cell
    for (const ids of Object.values(b.grid.cells)) {
      expect(ids).not.toContain('h2');
    }
    // active hubs appear in at least one cell
    const activeIds = new Set(Object.values(b.grid.cells).flat());
    expect(activeIds).toContain('h1');
    expect(activeIds).toContain('h3');
  });
});

describe('loadBundle', () => {
  it('resolve parity with buildBundle registry', () => {
    const bundle = buildBundle('Jammu', hubs);
    const registry = loadBundle(bundle);

    const res = registry.resolve({ lat: 32.7266, lng: 74.8610 });
    expect(res.serviceable).toBe(true);
    expect(res.hubId).toBe('h1');

    const res2 = registry.resolve({ lat: 33.0, lng: 75.0 });
    expect(res2.serviceable).toBe(false);
  });
});
