import { describe, it, expect } from 'vitest';
import { JsonHubSource } from '../src/json-hub-source';

const SOURCE = new JsonHubSource(
  joinPath('packages/cities/generated/jammu.json')
);

function joinPath(p: string): string {
  return require('path').join(process.cwd(), p);
}

describe('JsonHubSource', () => {
  it('loads 43 total / 34 active hubs from jammu config', async () => {
    const hubs = await SOURCE.loadHubs('jammu');
    expect(hubs).toHaveLength(43);
    const active = hubs.filter((h) => h.active !== false);
    expect(active).toHaveLength(34);
    const inactive = hubs.filter((h) => h.active === false);
    expect(inactive.length).toBe(9);
  });

  it('throws when cityId does not match config city', async () => {
    await expect(SOURCE.loadHubs('delhi')).rejects.toThrow();
  });

  it('loadConfig returns validated config', () => {
    const config = SOURCE.loadConfig();
    expect(config.city).toBe('Jammu');
    expect(config.hubs.length).toBe(43);
  });
});
