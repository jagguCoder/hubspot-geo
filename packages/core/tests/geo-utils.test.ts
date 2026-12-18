import { describe, it, expect } from 'vitest';
import { haversineDistance, EPSILON_KM, isWithinKm, bboxContains } from '../src/geo-utils';
import type { Point } from '../src/types';

const JAMMU: Point = { lat: 32.7266, lng: 74.8610 };
const DELHI: Point = { lat: 28.6139, lng: 77.2090 };

describe('haversineDistance', () => {
  it('returns 0 for the same point', () => {
    expect(haversineDistance(JAMMU, JAMMU)).toBe(0);
  });
  it('computes Jammu to Delhi between 500 and 700 km', () => {
    const d = haversineDistance(JAMMU, DELHI);
    expect(d).toBeGreaterThan(500);
    expect(d).toBeLessThan(700);
  });
  it('is symmetric', () => {
    expect(haversineDistance(JAMMU, DELHI)).toBe(haversineDistance(DELHI, JAMMU));
  });
});

describe('EPSILON_KM boundary rule', () => {
  it('point exactly on radius counts as inside', () => {
    const edge: Point = { lat: JAMMU.lat + 5 / 111.32, lng: JAMMU.lng };
    expect(isWithinKm(JAMMU, edge, 5)).toBe(true);
  });
  it('point just outside radius counts as outside', () => {
    const outside: Point = { lat: JAMMU.lat + 5.01 / 111, lng: JAMMU.lng };
    expect(isWithinKm(JAMMU, outside, 5)).toBe(false);
  });
});

describe('bboxContains', () => {
  const bbox = { minLat: 32, maxLat: 33, minLng: 74, maxLng: 75 };
  it('inside is true', () => expect(bboxContains(bbox, { lat: 32.5, lng: 74.5 })).toBe(true));
  it('outside is false', () => expect(bboxContains(bbox, { lat: 31, lng: 74.5 })).toBe(false));
  it('exact edge counts as inside', () => expect(bboxContains(bbox, { lat: 32, lng: 74.5 })).toBe(true));
});
