import { describe, it, expect } from 'vitest';
import { HexagonShape } from '../../src/shapes/hexagon';

describe('HexagonShape skeleton', () => {
  const hex = new HexagonShape({ lat: 32.7266, lng: 74.8610 }, 5);

  it('is interface-compatible placeholder: contains false', () =>
    expect(hex.contains({ lat: 32.7266, lng: 74.8610 })).toBe(false));
  it('areaKm2 is 0', () => expect(hex.areaKm2()).toBe(0));
  it('bbox is empty sentinel', () => {
    const b = hex.bbox();
    expect(b.minLat).toBe(Infinity);
    expect(b.maxLat).toBe(-Infinity);
  });
});
