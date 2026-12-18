import { describe, it, expect } from 'vitest';
import { CircleShape, HubRegistry, GridIndex } from '../src/index';

const JAMMU = { lat: 32.7266, lng: 74.8610 };

function circleAt(center: typeof JAMMU, radiusKm: number, id: string, priority = 0) {
  return { id, shape: new CircleShape(center, radiusKm), priority, anchor: center };
}

describe('HubRegistry', () => {
  it('point inside one hub → serviceable true', () => {
    const index = new GridIndex(0.05);
    const reg = new HubRegistry(
      { hubs: [circleAt(JAMMU, 5, 'hub-inside')] },
      index
    );
    const res = reg.resolve({ lat: 32.7266, lng: 74.8610 });
    expect(res.serviceable).toBe(true);
    expect(res.hubId).toBe('hub-inside');
    expect(res.distanceKm).toBeCloseTo(0, 4);
  });

  it('point outside all hubs → serviceable false', () => {
    const index = new GridIndex(0.05);
    const reg = new HubRegistry(
      { hubs: [circleAt(JAMMU, 5, 'hub-out')] },
      index
    );
    const res = reg.resolve({ lat: 33.5, lng: 75.5 });
    expect(res.serviceable).toBe(false);
    expect(res.hubId).toBeUndefined();
  });

  it('overlapping hubs: smaller area wins', () => {
    const index = new GridIndex(0.05);
    const reg = new HubRegistry(
      {
        hubs: [
          circleAt(JAMMU, 10, 'big', 1),
          circleAt(JAMMU, 5, 'small', 9),
        ],
      },
      index
    );
    const res = reg.resolve(JAMMU);
    expect(res.serviceable).toBe(true);
    expect(res.hubId).toBe('small');
    expect(res.matchedShapes).toEqual(expect.arrayContaining(['big', 'small']));
  });

  it('overlapping equal-area hubs: lower priority wins', () => {
    const index = new GridIndex(0.05);
    const reg = new HubRegistry(
      {
        hubs: [
          circleAt(JAMMU, 5, 'high-prio', 5),
          circleAt(JAMMU, 5, 'low-prio', 1),
        ],
      },
      index
    );
    const res = reg.resolve(JAMMU);
    expect(res.serviceable).toBe(true);
    expect(res.hubId).toBe('low-prio');
  });

  it('point exactly on boundary → INSIDE (epsilon rule)', () => {
    const index = new GridIndex(0.05);
    const reg = new HubRegistry(
      { hubs: [circleAt(JAMMU, 5, 'edge')] },
      index
    );
    const edge = { lat: JAMMU.lat + 5 / 111.32, lng: JAMMU.lng };
    const res = reg.resolve(edge);
    expect(res.serviceable).toBe(true);
    expect(res.hubId).toBe('edge');
  });

  it('getHub / listHubs / removeHub', () => {
    const index = new GridIndex(0.05);
    const reg = new HubRegistry(
      { hubs: [circleAt(JAMMU, 5, 'crud')] },
      index
    );
    expect(reg.listHubs()).toContain('crud');
    expect(reg.getHub('crud')?.shape).toBeInstanceOf(CircleShape);
    reg.removeHub('crud');
    expect(reg.listHubs()).not.toContain('crud');
    expect(reg.resolve(JAMMU).serviceable).toBe(false);
  });
});
