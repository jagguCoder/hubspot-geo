import { describe, it, expect } from 'vitest';
import path from 'path';
import type { Hub } from '@hubspot-geo/cities';
import {
  buildHub,
  dedupeIdenticalCenters,
  defaultRadiusKm,
  loadOverrides,
  normalizeOfficeType,
  priorityFor,
  isInJammuCityCore,
} from '../scripts/build-jammu-hubs';
import type { OverrideEntry } from '../scripts/build-jammu-hubs';

const OVERRIDES_FILE = loadOverrides(path.join(process.cwd(), 'packages/cities/overrides/jammu.overrides.json'));
const OVERRIDES = new Map<string, OverrideEntry>(Object.entries(OVERRIDES_FILE.overrides));

const ROW = (
  pincode: string,
  officename: string,
  officetype: string,
  lat: number,
  lng: number
) => ({ pincode, officename, officetype, latitude: lat, longitude: lng });

function asCircle(s: Hub['shape']) {
  expect(s.type).toBe('circle');
  return s as Extract<Hub['shape'], { type: 'circle' }>;
}

function circleCenter(hub: Hub) {
  return asCircle(hub.shape).center;
}

describe('normalizeOfficeType', () => {
  it('treats PO as SO and uppercases/trim others', () => {
    expect(normalizeOfficeType('PO')).toBe('SO');
    expect(normalizeOfficeType(' ho ')).toBe('HO');
    expect(normalizeOfficeType('bo')).toBe('BO');
  });
});

describe('priorityFor / defaultRadiusKm', () => {
  it('HO priority 1 radius 10, SO priority 2 radius 7, BO priority 3 radius 5', () => {
    expect(priorityFor('HO')).toBe(1);
    expect(priorityFor('SO')).toBe(2);
    expect(priorityFor('BO')).toBe(3);
    expect(priorityFor('PO')).toBe(2);
    expect(defaultRadiusKm('HO')).toBe(10);
    expect(defaultRadiusKm('SO')).toBe(7);
    expect(defaultRadiusKm('BO')).toBe(5);
    expect(defaultRadiusKm('PO')).toBe(7);
  });
});

describe('isInJammuCityCore', () => {
  it('marks Jammu city core hubs active and district hubs inactive', () => {
    expect(isInJammuCityCore(32.7266, 74.8610)).toBe(true);
    expect(isInJammuCityCore(32.55, 74.70)).toBe(true);
    expect(isInJammuCityCore(32.85, 75.05)).toBe(true);
    expect(isInJammuCityCore(32.50, 74.17)).toBe(false);
    expect(isInJammuCityCore(32.90, 74.80)).toBe(false);
    expect(isInJammuCityCore(32.70, 75.40)).toBe(false);
  });
});

describe('buildHub', () => {
  it('applies Janipur override (180007)', () => {
    const { hub, overrideApplied } = buildHub(
      ROW('180007', 'Janipur SO', 'PO', 34.754262, 74.859485),
      OVERRIDES
    );
    expect(overrideApplied?.pin).toBe('180007');
    expect(circleCenter(hub)).toEqual({ lat: 32.7333, lng: 74.85 });
    expect(hub.priority).toBe(2);
    expect(asCircle(hub.shape).radiusKm).toBe(7);
    expect(hub.active).toBe(true);
  });

  it('applies Muthi override (181205)', () => {
    const { hub, overrideApplied } = buildHub(
      ROW('181205', 'Muthi SO', 'PO', 34.75832, 74.814157),
      OVERRIDES
    );
    expect(overrideApplied?.pin).toBe('181205');
    expect(circleCenter(hub)).toEqual({ lat: 32.75, lng: 74.81 });
    expect(hub.priority).toBe(2);
    expect(asCircle(hub.shape).radiusKm).toBe(7);
  });

  it('falls back to digit-typo correction when no override exists', () => {
    const overrides = new Map<string, OverrideEntry>();
    const { hub, typoCorrected } = buildHub(ROW('990001', 'Typo SO', 'SO', 34.75, 74.85), overrides);
    expect(typoCorrected).toBe(true);
    expect(circleCenter(hub).lat).toBeCloseTo(32.75, 6);
    expect(circleCenter(hub).lng).toBe(74.85);
  });

  it('BO keeps priority 3 and radius 5', () => {
    const { hub } = buildHub(ROW('180002', 'Gho Manhasan BO', 'BO', 32.72, 74.84), OVERRIDES);
    expect(hub.priority).toBe(3);
    expect(asCircle(hub.shape).radiusKm).toBe(5);
  });
});

describe('dedupeIdenticalCenters', () => {
  it('keeps lower hubId as primary for identical HO centers and marks the duplicate inactive', () => {
    const hubs: Hub[] = [
      {
        id: '180004',
        name: 'Gandhinagar HO',
        priority: 1,
        active: true,
        shape: { type: 'circle', center: { lat: 32.6984722, lng: 74.8575833 }, radiusKm: 10 },
      },
      {
        id: '180001',
        name: 'Jammu HO',
        priority: 1,
        active: true,
        shape: { type: 'circle', center: { lat: 32.6984722, lng: 74.8575833 }, radiusKm: 10 },
      },
    ];
    const { hubs: result, collapsed } = dedupeIdenticalCenters(hubs);
    expect(collapsed).toBe(1);
    expect(result).toHaveLength(2);
    expect(result.find((h) => h.id === '180001')?.active).toBe(true);
    expect(result.find((h) => h.id === '180004')?.active).toBe(false);
  });

  it('keeps distinct centers untouched', () => {
    const hubs: Hub[] = [
      {
        id: '180001',
        name: 'A',
        priority: 1,
        active: true,
        shape: { type: 'circle', center: { lat: 32.69, lng: 74.85 }, radiusKm: 10 },
      },
      {
        id: '180002',
        name: 'B',
        priority: 3,
        active: true,
        shape: { type: 'circle', center: { lat: 32.72, lng: 74.84 }, radiusKm: 5 },
      },
    ];
    const { hubs: result, collapsed } = dedupeIdenticalCenters(hubs);
    expect(collapsed).toBe(0);
    expect(result).toHaveLength(2);
    expect(result.every((h) => h.active === true)).toBe(true);
  });
});

describe('overrides file', () => {
  it('contains Janipur and Muthi overrides', () => {
    expect(OVERRIDES_FILE.overrides['180007']?.lat).toBe(32.7333);
    expect(OVERRIDES_FILE.overrides['181205']?.lat).toBe(32.75);
  });
});
