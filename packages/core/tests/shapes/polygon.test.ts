import { describe, it, expect } from 'vitest';
import { PolygonShape } from '../../src/shapes/polygon';
import type { GeoJSONPolygon } from '../../src/shapes/polygon';
import type { Point } from '../../src/types';

const POLYGON: GeoJSONPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [74.8500, 32.7400],
      [74.8800, 32.7400],
      [74.8800, 32.7600],
      [74.8500, 32.7600],
      [74.8500, 32.7400],
    ],
  ],
};

describe('PolygonShape', () => {
  const poly = new PolygonShape(POLYGON);

  it('contains inside point', () => expect(poly.contains({ lat: 32.75, lng: 74.865 })).toBe(true));
  it('excludes outside point', () => expect(poly.contains({ lat: 32.70, lng: 74.86 })).toBe(false));
  it('point on boundary edge counts as inside', () => {
    expect(poly.contains({ lat: 32.76, lng: 74.865 })).toBe(true);
  });
  it('bbox bounds the ring', () => {
    const b = poly.bbox();
    expect(b.minLat).toBe(32.74);
    expect(b.maxLat).toBe(32.76);
    expect(b.minLng).toBe(74.85);
    expect(b.maxLng).toBe(74.88);
  });
  it('areaKm2 is positive', () => expect(poly.areaKm2()).toBeGreaterThan(0));
});
