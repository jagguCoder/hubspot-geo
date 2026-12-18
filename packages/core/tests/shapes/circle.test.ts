import { describe, it, expect } from 'vitest';
import { CircleShape } from '../../src/shapes/circle';
import type { Point } from '../../src/types';

const CENTER: Point = { lat: 32.7266, lng: 74.8610 };

describe('CircleShape', () => {
  const circle = new CircleShape(CENTER, 5);

  it('contains center', () => expect(circle.contains(CENTER)).toBe(true));
  it('contains inside point', () => expect(circle.contains({ lat: 32.73, lng: 74.86 })).toBe(true));
  it('excludes outside point', () => expect(circle.contains({ lat: 32.8, lng: 74.9 })).toBe(false));
  it('point exactly on boundary counts as inside', () => {
    const edge: Point = { lat: CENTER.lat + 5 / 111.32, lng: CENTER.lng };
    expect(circle.contains(edge)).toBe(true);
  });
  it('bbox contains center', () => {
    const b = circle.bbox();
    expect(b.minLat).toBeLessThanOrEqual(CENTER.lat);
    expect(b.maxLat).toBeGreaterThanOrEqual(CENTER.lat);
    expect(b.minLng).toBeLessThanOrEqual(CENTER.lng);
    expect(b.maxLng).toBeGreaterThanOrEqual(CENTER.lng);
  });
  it('areaKm2 is pi r squared', () => expect(circle.areaKm2()).toBeCloseTo(Math.PI * 25, 4));
});
