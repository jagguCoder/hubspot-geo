import { describe, it, expect } from 'vitest';
import { loadCityConfig, jammuConfig } from '../src/index';
import type { CityConfig } from '../src/config';

describe('loadCityConfig', () => {
  it('parses valid Jammu config', () => {
    const cfg = loadCityConfig({
      city: 'Jammu',
      country: 'India',
      hubs: [
        {
          id: 'h1',
          name: 'Hub 1',
          priority: 1,
          shape: { type: 'circle', center: { lat: 32.7266, lng: 74.8610 }, radiusKm: 5 },
        },
      ],
    });
    expect(cfg.city).toBe('Jammu');
    expect(cfg.hubs).toHaveLength(1);
  });

  it('exposes jammuConfig fixture with two hubs', () => {
    expect(jammuConfig.city).toBe('Jammu');
    expect(jammuConfig.hubs).toHaveLength(2);
    expect(jammuConfig.hubs[0].id).toBe('jammu-central');
  });

  it('rejects invalid coordinates', () => {
    expect(() =>
      loadCityConfig({
        city: 'Jammu',
        country: 'India',
        hubs: [
          {
            id: 'h1',
            name: 'Hub 1',
            priority: 1,
            shape: { type: 'circle', center: { lat: 91, lng: 74.8610 }, radiusKm: 5 },
          },
        ],
      })
    ).toThrow();
  });

  it('rejects unknown shape type', () => {
    expect(() =>
      loadCityConfig({
        city: 'Jammu',
        country: 'India',
        hubs: [
          {
            id: 'h1',
            name: 'Hub 1',
            priority: 1,
            shape: { type: 'rect', center: { lat: 32.7266, lng: 74.8610 }, radiusKm: 5 } as unknown,
          },
        ],
      })
    ).toThrow();
  });

  it('applies default active: true and jammuCityOnly: true', () => {
    const cfg = loadCityConfig({
      city: 'Jammu',
      country: 'India',
      hubs: [
        {
          id: 'h1',
          name: 'Hub 1',
          priority: 1,
          shape: { type: 'circle', center: { lat: 32.7266, lng: 74.8610 }, radiusKm: 5 },
        },
      ],
    });
    expect(cfg.hubs[0].active).toBe(true);
    expect(cfg.jammuCityOnly).toBe(true);
  });

  it('honors active: false on a hub', () => {
    const cfg = loadCityConfig({
      city: 'Jammu',
      country: 'India',
      jammuCityOnly: true,
      hubs: [
        {
          id: 'h1',
          name: 'Hub 1',
          priority: 1,
          active: false,
          shape: { type: 'circle', center: { lat: 32.7266, lng: 74.8610 }, radiusKm: 5 },
        },
      ],
    });
    expect(cfg.hubs[0].active).toBe(false);
  });
});
