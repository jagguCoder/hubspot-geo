import { describe, it, expect } from 'vitest';
import {
  parseArgs,
  matchesFilter,
  parseAndCleanCity,
  correctLatTypoToBbox,
  isInBbox,
  type CityCliArgs,
} from '../scripts/generate-city';

const CSV_HEADER =
  'circlename,regionname,divisionname,officename,pincode,officetype,delivery,district,statename,latitude,longitude';

function csvRow(pin: string, state: string, district: string, lat: string, lng: string, officetype = 'SO'): string {
  return `Circle,Region,Division,Office ${pin},${pin},${officetype},Delivery,${district},"${state}",${lat},${lng}`;
}

function csv(...rows: string[]): string {
  return [CSV_HEADER, ...rows].join('\n');
}

describe('parseArgs', () => {
  it('parses required --state and --out', () => {
    const args = parseArgs(['node', 'script.ts', '--state', 'Telangana', '--out', '/tmp/out.json']);
    expect(args.state).toBe('Telangana');
    expect(args.out).toBe('/tmp/out.json');
    expect(args.district).toBeUndefined();
    expect(args.bbox).toBeUndefined();
  });

  it('parses --district and --bbox', () => {
    const args = parseArgs([
      'node',
      'script.ts',
      '--state',
      'Jammu and Kashmir',
      '--district',
      'Jammu',
      '--bbox',
      '32.3,33.3,74.0,76.0',
      '--out',
      '/tmp/jammu.json',
    ]);
    expect(args.state).toBe('Jammu and Kashmir');
    expect(args.district).toBe('Jammu');
    expect(args.bbox).toEqual({ latMin: 32.3, latMax: 33.3, lngMin: 74.0, lngMax: 76.0 });
    expect(args.out).toBe('/tmp/jammu.json');
  });

  it('throws on missing --state', () => {
    expect(() => parseArgs(['node', 'script.ts', '--out', '/tmp/out.json'])).toThrow(/--state is required/);
  });

  it('throws on missing --out', () => {
    expect(() => parseArgs(['node', 'script.ts', '--state', 'Telangana'])).toThrow(/--out is required/);
  });

  it('throws on invalid --bbox', () => {
    expect(() =>
      parseArgs(['node', 'script.ts', '--state', 'Telangana', '--bbox', 'a,b,c,d', '--out', '/tmp/out.json'])
    ).toThrow(/Invalid --bbox/);
  });

  it('treats --state as substring match', () => {
    const args = parseArgs(['node', 'script.ts', '--state', 'kana', '--out', '/tmp/out.json']);
    expect(args.state).toBe('kana');
  });
});

describe('matchesFilter', () => {
  const args: CityCliArgs = { state: 'Jammu and Kashmir', out: '/tmp/out.json' };

  it('matches state case-insensitively', () => {
    expect(matchesFilter('JAMMU AND KASHMIR', 'Jammu', args)).toBe(true);
    expect(matchesFilter('jammu and kashmir', 'Jammu', args)).toBe(true);
  });

  it('rejects non-matching state', () => {
    expect(matchesFilter('Telangana', 'Adilabad', args)).toBe(false);
  });

  it('matches district when provided', () => {
    const withDistrict: CityCliArgs = { state: 'Jammu and Kashmir', district: 'Jammu', out: '/tmp/out.json' };
    expect(matchesFilter('Jammu and Kashmir', 'Jammu', withDistrict)).toBe(true);
    expect(matchesFilter('Jammu and Kashmir', 'Srinagar', withDistrict)).toBe(false);
  });

  it('district match is case-insensitive substring', () => {
    const withDistrict: CityCliArgs = { state: 'Jammu and Kashmir', district: 'jam', out: '/tmp/out.json' };
    expect(matchesFilter('Jammu and Kashmir', 'Jammu', withDistrict)).toBe(true);
  });
});

describe('correctLatTypoToBbox', () => {
  const bbox = { latMin: 32.3, latMax: 33.3, lngMin: 74.0, lngMax: 76.0 };

  it('leaves coords inside bbox untouched', () => {
    expect(correctLatTypoToBbox(32.7266, 74.8610, bbox)).toEqual({ lat: 32.7266, fixed: false });
  });

  it('corrects 34.75 -> 32.75 when corrected lat lands in bbox', () => {
    expect(correctLatTypoToBbox(34.75, 74.85, bbox)).toEqual({ lat: 32.75, fixed: true });
  });

  it('does not correct when corrected lat still outside bbox', () => {
    expect(correctLatTypoToBbox(40.0, 74.85, bbox)).toEqual({ lat: 40.0, fixed: false });
  });
});

describe('isInBbox', () => {
  const bbox = { latMin: 32.3, latMax: 33.3, lngMin: 74.0, lngMax: 76.0 };

  it('accepts boundary and inside', () => {
    expect(isInBbox(32.3, 74.0, bbox)).toBe(true);
    expect(isInBbox(33.3, 76.0, bbox)).toBe(true);
    expect(isInBbox(32.7266, 74.8610, bbox)).toBe(true);
  });

  it('rejects outside', () => {
    expect(isInBbox(25.75, 75.38, bbox)).toBe(false);
    expect(isInBbox(32.7266, 73.0, bbox)).toBe(false);
  });
});

describe('parseAndCleanCity', () => {
  it('filters by state only', () => {
    const { cleaned, stats } = parseAndCleanCity(
      csv(
        csvRow('500001', 'Telangana', 'Hyderabad', '17.4', '78.4'),
        csvRow('500002', 'Telangana', 'Ranga Reddy', '17.3', '78.3'),
        csvRow('110001', 'Delhi', 'Central Delhi', '28.6', '77.2')
      ),
      { state: 'Telangana', out: '/tmp/out.json' }
    );
    expect(cleaned).toHaveLength(2);
    expect(stats.matchedRows).toBe(2);
    expect(stats.hoCount).toBe(0);
    expect(stats.soCount).toBe(2);
  });

  it('filters by state + district', () => {
    const { cleaned, stats } = parseAndCleanCity(
      csv(
        csvRow('180001', 'Jammu and Kashmir', 'Jammu', '32.7', '74.8'),
        csvRow('180002', 'Jammu and Kashmir', 'Srinagar', '34.0', '74.8')
      ),
      { state: 'Jammu and Kashmir', district: 'Jammu', out: '/tmp/out.json' }
    );
    expect(cleaned).toHaveLength(1);
    expect(stats.matchedRows).toBe(1);
    expect(cleaned[0].pincode).toBe('180001');
  });

  it('skips rows outside bbox when bbox provided', () => {
    const { cleaned, stats } = parseAndCleanCity(
      csv(
        csvRow('180001', 'Jammu and Kashmir', 'Jammu', '32.7', '74.8'),
        csvRow('181132', 'Jammu and Kashmir', 'Jammu', '25.75', '75.38') // Deoli - outside Jammu bbox
      ),
      { state: 'Jammu and Kashmir', district: 'Jammu', bbox: { latMin: 32.3, latMax: 33.3, lngMin: 74.0, lngMax: 76.0 }, out: '/tmp/out.json' }
    );
    expect(cleaned).toHaveLength(1);
    expect(stats.skippedOutsideBbox).toBe(1);
    expect(cleaned[0].pincode).toBe('180001');
  });

  it('corrects lat digit-typo to bbox (34.75 -> 32.75)', () => {
    const { cleaned, stats } = parseAndCleanCity(
      csv(csvRow('180007', 'Jammu and Kashmir', 'Jammu', '34.75', '74.85')),
      { state: 'Jammu and Kashmir', district: 'Jammu', bbox: { latMin: 32.3, latMax: 33.3, lngMin: 74.0, lngMax: 76.0 }, out: '/tmp/out.json' }
    );
    expect(cleaned).toHaveLength(1);
    expect(stats.typoFixed).toBe(1);
    expect(cleaned[0].latitude).toBeCloseTo(32.75, 6);
  });

  it('dedups by pincode keeping HO priority', () => {
    const { cleaned } = parseAndCleanCity(
      csv(
        csvRow('180001', 'Jammu and Kashmir', 'Jammu', '32.7', '74.8', 'BO'),
        csvRow('180001', 'Jammu and Kashmir', 'Jammu', '32.7', '74.8', 'HO')
      ),
      { state: 'Jammu and Kashmir', district: 'Jammu', out: '/tmp/out.json' }
    );
    expect(cleaned).toHaveLength(1);
    expect(cleaned[0].officetype).toBe('HO');
  });

  it('normalizes PO to SO in stats', () => {
    const { stats } = parseAndCleanCity(
      csv(csvRow('180005', 'Jammu and Kashmir', 'Jammu', '32.7', '74.8', 'PO')),
      { state: 'Jammu and Kashmir', district: 'Jammu', out: '/tmp/out.json' }
    );
    expect(stats.soCount).toBe(1);
  });
});
