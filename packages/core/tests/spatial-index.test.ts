import { describe, it, expect } from 'vitest';
import { GridIndex } from '../src/spatial-index';
import { CircleShape, PolygonShape } from '../src/index';
import type { BBox } from '../src/types';

const JAMMU: { lat: number; lng: number } = { lat: 32.7266, lng: 74.8610 };

describe('GridIndex', () => {
  it('insert single-cell shape and query returns candidate', () => {
    const index = new GridIndex(0.05);
    const shape = new CircleShape(JAMMU, 0.5);
    index.insert('hub-a', shape);
    const bbox: BBox = { minLat: 32.72, maxLat: 32.73, minLng: 74.85, maxLng: 74.87 };
    expect(index.query(bbox)).toContain('hub-a');
  });

  it('insert multi-cell shape and query returns candidate', () => {
    const index = new GridIndex(0.05);
    const shape = new CircleShape(JAMMU, 5);
    index.insert('hub-b', shape);
    const bbox: BBox = { minLat: 32.7, maxLat: 32.75, minLng: 74.8, maxLng: 74.9 };
    expect(index.query(bbox)).toContain('hub-b');
  });

  it('query returns deduplicated candidates', () => {
    const index = new GridIndex(0.05);
    const shape = new CircleShape(JAMMU, 5);
    index.insert('hub-c', shape);
    const bbox: BBox = { minLat: 32.7, maxLat: 32.75, minLng: 74.8, maxLng: 74.9 };
    const result = index.query(bbox);
    expect(result).toEqual([...new Set(result)]);
    expect(result.filter((id) => id === 'hub-c')).toHaveLength(1);
  });

  it('shape bbox touching cell boundary includes both cells', () => {
    const index = new GridIndex(0.05);
    const poly = new PolygonShape({
      type: 'Polygon',
      coordinates: [
        [
          [74.90, 32.70],
          [74.95, 32.70],
          [74.95, 32.75],
          [74.90, 32.75],
          [74.90, 32.70],
        ],
      ],
    });
    index.insert('hub-d', poly);
    const bbox: BBox = { minLat: 32.72, maxLat: 32.73, minLng: 74.899, maxLng: 74.9005 };
    expect(index.query(bbox)).toContain('hub-d');
  });

  it('remove removes candidate from query', () => {
    const index = new GridIndex(0.05);
    const shape = new CircleShape(JAMMU, 0.5);
    index.insert('hub-e', shape);
    index.remove('hub-e');
    const bbox: BBox = { minLat: 32.72, maxLat: 32.73, minLng: 74.85, maxLng: 74.87 };
    expect(index.query(bbox)).not.toContain('hub-e');
  });

  it('clear empties the index', () => {
    const index = new GridIndex(0.05);
    index.insert('hub-f', new CircleShape(JAMMU, 0.5));
    index.clear();
    expect(index.query({ minLat: 32, maxLat: 33, minLng: 74, maxLng: 75 })).toEqual([]);
  });
});
