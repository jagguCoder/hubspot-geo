import { describe, it, expect } from 'vitest';
import { overlapPolicy } from '../src/geo-utils';

describe('overlapPolicy', () => {
  it('smaller area wins', () => {
    expect(
      overlapPolicy({ areaKm2: 10, priority: 5, distanceKm: 0, hubId: 'a' }, { areaKm2: 20, priority: 1, distanceKm: 0, hubId: 'b' })
    ).toBe('a');
  });
  it('equal area: lower priority wins', () => {
    expect(
      overlapPolicy({ areaKm2: 10, priority: 2, distanceKm: 0, hubId: 'a' }, { areaKm2: 10, priority: 1, distanceKm: 0, hubId: 'b' })
    ).toBe('b');
  });
  it('equal area and priority: nearer hub wins', () => {
    expect(
      overlapPolicy({ areaKm2: 10, priority: 1, distanceKm: 2, hubId: 'far' }, { areaKm2: 10, priority: 1, distanceKm: 1, hubId: 'near' })
    ).toBe('b');
  });
  it('equal area, priority and distance: lower hubId wins', () => {
    expect(
      overlapPolicy({ areaKm2: 10, priority: 1, distanceKm: 1, hubId: 'hub-b' }, { areaKm2: 10, priority: 1, distanceKm: 1, hubId: 'hub-a' })
    ).toBe('b');
    expect(
      overlapPolicy({ areaKm2: 10, priority: 1, distanceKm: 1, hubId: 'hub-a' }, { areaKm2: 10, priority: 1, distanceKm: 1, hubId: 'hub-b' })
    ).toBe('a');
  });
});
