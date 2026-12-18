import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  parseCsvLine,
  isJammuRow,
  isNumeric,
  normalizeOfficeType,
  correctLatTypo,
  isInJammuRegion,
  parseAndClean,
} from '../scripts/generate-jammu-config';
import { CityConfigSchema } from '@hubspot-geo/cities';

const HEADER =
  'circlename,regionname,divisionname,officename,pincode,officetype,delivery,district,statename,latitude,longitude';

function csv(...rows: string[]): string {
  return [HEADER, ...rows].join('\n');
}

const JAMMU_ROW = (pin: string, officetype: string, lat: string, lng: string): string =>
  `"Jammu Kashmir Circle","Jammu Region","Jammu Division","Office ${pin}",${pin},${officetype},Delivery,JAMMU,"JAMMU AND KASHMIR",${lat},${lng}`;

describe('parseCsvLine', () => {
  it('splits simple row', () => {
    expect(parseCsvLine('a,b,c')).toEqual(['a', 'b', 'c']);
  });
  it('handles quoted field with embedded comma', () => {
    expect(parseCsvLine('"Jammu Kashmir Circle","Srinagar HQ Region",Jammu')).toEqual([
      'Jammu Kashmir Circle',
      'Srinagar HQ Region',
      'Jammu',
    ]);
  });
  it('handles escaped double quotes inside quoted field', () => {
    expect(parseCsvLine('"Say ""hi""",b')).toEqual(['Say "hi"', 'b']);
  });
  it('keeps NA and empty fields as-is', () => {
    expect(parseCsvLine('a,NA,,b')).toEqual(['a', 'NA', '', 'b']);
  });
});

describe('isJammuRow', () => {
  it('JAMMU AND KASHMIR + JAMMU district is true', () => {
    expect(isJammuRow('JAMMU AND KASHMIR', 'JAMMU')).toBe(true);
  });
  it('JAMMU AND KASHMIR + other district is false', () => {
    expect(isJammuRow('JAMMU AND KASHMIR', 'SRINAGAR')).toBe(false);
  });
  it('LADAKH + JAMMU district is true', () => {
    expect(isJammuRow('LADAKH', 'JAMMU')).toBe(true);
  });
  it('non-Jammu state is false', () => {
    expect(isJammuRow('TELANGANA', 'ADILABAD')).toBe(false);
  });
  it('case-insensitive and trims spaces', () => {
    expect(isJammuRow('  Jammu and kashmir  ', '  jammu  ')).toBe(true);
  });
});

describe('isNumeric', () => {
  it('accepts valid numbers', () => {
    expect(isNumeric('32.7266')).toBe(true);
    expect(isNumeric('-74.8610')).toBe(true);
    expect(isNumeric('0')).toBe(true);
  });
  it('rejects NA and empty', () => {
    expect(isNumeric('NA')).toBe(false);
    expect(isNumeric('')).toBe(false);
    expect(isNumeric('  ')).toBe(false);
  });
});

describe('normalizeOfficeType', () => {
  it('trims and uppercases officetype', () => {
    expect(normalizeOfficeType(' ho ')).toBe('HO');
    expect(normalizeOfficeType('so')).toBe('SO');
    expect(normalizeOfficeType('BO')).toBe('BO');
  });
  it('treats PO as SO', () => {
    expect(normalizeOfficeType('PO')).toBe('SO');
  });
});

describe('correctLatTypo', () => {
  it('corrects 34.x latitude with Jammu longitude range by subtracting 2', () => {
    expect(correctLatTypo(34.754262, 74.859485)).toEqual({ lat: 32.754262, fixed: true });
    expect(correctLatTypo(34.0, 74.0)).toEqual({ lat: 32.0, fixed: true });
  });
  it('leaves coords outside the typo band untouched', () => {
    expect(correctLatTypo(32.7266, 74.8610)).toEqual({ lat: 32.7266, fixed: false });
    expect(correctLatTypo(34.75, 75.8)).toEqual({ lat: 34.75, fixed: false });
    expect(correctLatTypo(33.0, 74.85)).toEqual({ lat: 33.0, fixed: false });
  });
});

describe('isInJammuRegion', () => {
  it('accepts coords inside Jammu region bbox', () => {
    expect(isInJammuRegion(32.7266, 74.8610)).toBe(true);
    expect(isInJammuRegion(32.3, 74.0)).toBe(true);
    expect(isInJammuRegion(33.3, 76.0)).toBe(true);
  });
  it('rejects coords outside Jammu region bbox', () => {
    expect(isInJammuRegion(25.75, 75.38)).toBe(false); // Deoli
    expect(isInJammuRegion(33.88, 75.44)).toBe(false); // Mandal
    expect(isInJammuRegion(32.13, 75.61)).toBe(false); // Chak Chimna
    expect(isInJammuRegion(32.7, 73.0)).toBe(false);
  });
});

describe('parseAndClean', () => {
  it('swaps lat/lng when lat is longitude-range and lng is latitude-range', () => {
    const { cleaned, stats } = parseAndClean(
      csv(
        '"Jammu Kashmir Circle","Jammu Region","Jammu Division","A B.O",180001,BO,Delivery,JAMMU,"JAMMU AND KASHMIR",74.8610,32.7266'
      )
    );
    expect(stats.swappedFixed).toBe(1);
    expect(cleaned[0].latitude).toBeCloseTo(32.7266, 4);
    expect(cleaned[0].longitude).toBeCloseTo(74.8610, 4);
  });

  it('corrects lat digit-typo before Jammu bbox rejection (34.75 -> 32.75 kept)', () => {
    const { cleaned, stats } = parseAndClean(csv(JAMMU_ROW('180007', 'SO', '34.754262', '74.859485')));
    expect(stats.typoFixed).toBe(1);
    expect(stats.skippedOutsideJammu).toBe(0);
    expect(cleaned).toHaveLength(1);
    expect(cleaned[0].latitude).toBeCloseTo(32.754262, 4);
  });

  it('skips NA coordinates', () => {
    const { cleaned, stats } = parseAndClean(
      csv(
        JAMMU_ROW('180001', 'BO', 'NA', 'NA'),
        JAMMU_ROW('180002', 'BO', '32.7266', '74.8610')
      )
    );
    expect(stats.skippedNa).toBe(1);
    expect(cleaned).toHaveLength(1);
    expect(cleaned[0].pincode).toBe('180002');
  });

  it('skips Deoli 25.75 as outside Jammu region', () => {
    const { cleaned, stats } = parseAndClean(
      csv(
        JAMMU_ROW('181132', 'BO', '25.758218', '75.381816'),
        JAMMU_ROW('180001', 'HO', '32.6984722', '74.8575833')
      )
    );
    expect(stats.skippedOutsideJammu).toBe(1);
    expect(cleaned).toHaveLength(1);
    expect(cleaned[0].pincode).toBe('180001');
  });

  it('skips Mandal 33.88 and Chak Chimna 32.13 as outside Jammu region', () => {
    const { cleaned, stats } = parseAndClean(
      csv(
        JAMMU_ROW('180003', 'BO', '33.880683', '75.436391'),
        JAMMU_ROW('181141', 'BO', '32.135477', '75.612079'),
        JAMMU_ROW('180001', 'HO', '32.6984722', '74.8575833')
      )
    );
    expect(stats.skippedOutsideJammu).toBe(2);
    expect(cleaned).toHaveLength(1);
  });

  it('dedup picks HO over BO for same pincode', () => {
    const { cleaned } = parseAndClean(
      csv(
        JAMMU_ROW('180001', 'BO', '32.7266', '74.8610'),
        JAMMU_ROW('180001', 'SO', '32.7266', '74.8610'),
        JAMMU_ROW('180001', 'HO', '32.7266', '74.8610')
      )
    );
    expect(cleaned).toHaveLength(1);
    expect(cleaned[0].officetype).toBe('HO');
  });

  it('dedup picks Delivery over Non Delivery for same officetype', () => {
    const { cleaned } = parseAndClean(
      csv(
        JAMMU_ROW('180001', 'BO', '32.7266', '74.8610').replace(',BO,', ',"Non Delivery",'),
        JAMMU_ROW('180001', 'BO', '32.7266', '74.8610')
      )
    );
    expect(cleaned).toHaveLength(1);
    expect(cleaned[0].delivery).toBe('Delivery');
  });

  it('counts HO/SO/BO from normalized officetype (PO -> SO)', () => {
    const { cleaned, stats } = parseAndClean(
      csv(
        JAMMU_ROW('180001', 'HO', '32.6984722', '74.8575833'),
        JAMMU_ROW('180005', 'PO', '32.744988', '74.850679'),
        JAMMU_ROW('180002', 'BO', '32.722613', '74.837554')
      )
    );
    expect(cleaned).toHaveLength(3);
    expect(stats.hoCount).toBe(1);
    expect(stats.soCount).toBe(1);
    expect(stats.boCount).toBe(1);
    expect(cleaned.find((r) => r.pincode === '180005')?.officetype).toBe('SO');
  });
});

describe('generated jammu.json', () => {
  it('passes Zod cityConfigSchema validation', () => {
    const raw = readFileSync(
      join(process.cwd(), 'packages/cities/generated/jammu.json'),
      'utf8'
    );
    const config = JSON.parse(raw);
    const result = CityConfigSchema.safeParse(config);
    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error(result.error.message);
    }
    expect(result.data.city).toBe('Jammu');
    expect(result.data.hubs.length).toBeGreaterThan(0);
  });
});
