import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(process.cwd(), 'packages');
const CSV_PATH = path.join(ROOT, 'data-pipeline/raw/india-pincodes.csv.csv');
const OUT_PATH = path.join(ROOT, 'data-pipeline/generated/jammu-raw.json');

// Jammu region (district) validation bbox. Tighter than India-wide bbox:
// catches Deoli 25.75, Mandal 33.88, Chak Chimna 32.13, and out-of-district BO rows.
const JAMMU_LAT_MIN = 32.3;
const JAMMU_LAT_MAX = 33.3;
const JAMMU_LNG_MIN = 74.0;
const JAMMU_LNG_MAX = 76.0;

// Lat/lng swap heuristic bounds (India-wide). A latitude value in the longitude
// range means the two columns were swapped in the source row.
const INDIA_LAT_MIN = 6;
const INDIA_LAT_MAX = 38;
const INDIA_LNG_MIN = 68;
const INDIA_LNG_MAX = 98;

// Digit-typo band: source rows with lat 34.x but lng in Jammu's 74.x range are
// almost certainly a latitude off by +2 (e.g. 34.75 -> 32.75).
const TYPO_LAT_MIN = 34.0;
const TYPO_LAT_MAX = 35.5;
const TYPO_LNG_MIN = 74.0;
const TYPO_LNG_MAX = 75.5;

const OFFICE_RANK: Record<string, number> = { HO: 0, SO: 1, BO: 2 };

export function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let i = 0;
  const n = line.length;
  while (i < n) {
    if (line[i] === '"') {
      i++;
      let field = '';
      while (i < n) {
        const ch = line[i];
        if (ch === '"') {
          if (i + 1 < n && line[i + 1] === '"') {
            field += '"';
            i += 2;
          } else {
            i++;
            break;
          }
        } else {
          field += ch;
          i++;
        }
      }
      fields.push(field);
      if (i < n && line[i] === ',') i++;
    } else {
      const end = line.indexOf(',', i);
      if (end === -1) {
        fields.push(line.slice(i));
        i = n;
      } else {
        fields.push(line.slice(i, end));
        i = end + 1;
      }
    }
  }
  if (line.endsWith(',')) {
    fields.push('');
  }
  return fields;
}

export function isJammuRow(statename: string, district: string): boolean {
  const s = statename.trim().toUpperCase();
  const d = district.trim().toUpperCase();
  if (s === 'JAMMU AND KASHMIR' || s === 'LADAKH') {
    return d === 'JAMMU';
  }
  return s.includes('JAMMU');
}

export function isNumeric(v: string): boolean {
  return /^-?\d+(\.\d+)?$/.test(v.trim());
}

/** Normalize officetype: trim + uppercase, with PO treated as SO. */
export function normalizeOfficeType(officetype: string): string {
  const t = officetype.trim().toUpperCase();
  if (t === 'PO') return 'SO';
  return t;
}

export function correctLatTypo(lat: number, lng: number): { lat: number; fixed: boolean } {
  if (lat >= TYPO_LAT_MIN && lat <= TYPO_LAT_MAX && lng >= TYPO_LNG_MIN && lng <= TYPO_LNG_MAX) {
    return { lat: lat - 2, fixed: true };
  }
  return { lat, fixed: false };
}

export function isInJammuRegion(lat: number, lng: number): boolean {
  return lat >= JAMMU_LAT_MIN && lat <= JAMMU_LAT_MAX && lng >= JAMMU_LNG_MIN && lng <= JAMMU_LNG_MAX;
}

export interface RawRow {
  pincode: string;
  officename: string;
  district: string;
  statename: string;
  officetype: string;
  delivery: string;
  latitude: number;
  longitude: number;
}

export interface CleanStats {
  totalRows: number;
  jammuRows: number;
  skippedNa: number;
  typoFixed: number;
  skippedOutsideJammu: number;
  swappedFixed: number;
  uniquePincodes: number;
  hoCount: number;
  soCount: number;
  boCount: number;
}

const HEADER = [
  'circlename',
  'regionname',
  'divisionname',
  'officename',
  'pincode',
  'officetype',
  'delivery',
  'district',
  'statename',
  'latitude',
  'longitude',
];

const IDX = (name: string) => HEADER.indexOf(name);
const I_PIN = IDX('pincode');
const I_OFFICE = IDX('officename');
const I_DISTRICT = IDX('district');
const I_STATE = IDX('statename');
const I_TYPE = IDX('officetype');
const I_DELIVERY = IDX('delivery');
const I_LAT = IDX('latitude');
const I_LNG = IDX('longitude');

export function parseAndClean(csvText: string): { cleaned: RawRow[]; stats: CleanStats } {
  const lines = csvText.split(/\r?\n/).filter((l) => l.length > 0);

  let totalRows = 0;
  let jammuRows = 0;
  let skippedNa = 0;
  let typoFixed = 0;
  let skippedOutsideJammu = 0;
  let swappedFixed = 0;

  const byPin = new Map<string, RawRow[]>();

  for (let r = 1; r < lines.length; r++) {
    totalRows++;
    const fields = parseCsvLine(lines[r]);
    if (fields.length <= I_LAT) continue;
    const statename = fields[I_STATE];
    const district = fields[I_DISTRICT];
    if (!isJammuRow(statename, district)) continue;
    jammuRows++;

    const latRaw = fields[I_LAT];
    const lngRaw = fields[I_LNG];
    if (!isNumeric(latRaw) || !isNumeric(lngRaw)) {
      skippedNa++;
      continue;
    }
    let lat = parseFloat(latRaw);
    let lng = parseFloat(lngRaw);

    let swapped = false;
    if (lat >= INDIA_LNG_MIN && lat <= INDIA_LNG_MAX && lng >= INDIA_LAT_MIN && lng <= INDIA_LAT_MAX) {
      [lat, lng] = [lng, lat];
      swapped = true;
      swappedFixed++;
    }

    const { lat: correctedLat, fixed: typoCorrected } = correctLatTypo(lat, lng);
    if (typoCorrected) {
      lat = correctedLat;
      typoFixed++;
    }

    if (!isInJammuRegion(lat, lng)) {
      skippedOutsideJammu++;
      continue;
    }

    const row: RawRow = {
      pincode: fields[I_PIN].trim(),
      officename: fields[I_OFFICE].trim(),
      district: fields[I_DISTRICT].trim(),
      statename: fields[I_STATE].trim(),
      officetype: normalizeOfficeType(fields[I_TYPE]),
      delivery: fields[I_DELIVERY].trim(),
      latitude: lat,
      longitude: lng,
    };
    const arr = byPin.get(row.pincode) ?? [];
    arr.push(row);
    byPin.set(row.pincode, arr);
  }

  const cleaned: RawRow[] = [];
  for (const [pin, rows] of byPin) {
    rows.sort((a, b) => {
      const ra = OFFICE_RANK[a.officetype.toUpperCase()] ?? 3;
      const rb = OFFICE_RANK[b.officetype.toUpperCase()] ?? 3;
      if (ra !== rb) return ra - rb;
      const da = a.delivery.toUpperCase() === 'DELIVERY' ? 0 : 1;
      const db = b.delivery.toUpperCase() === 'DELIVERY' ? 0 : 1;
      return da - db;
    });
    cleaned.push(rows[0]);
  }

  cleaned.sort((a, b) => a.pincode.localeCompare(b.pincode));

  let hoCount = 0;
  let soCount = 0;
  let boCount = 0;
  for (const row of cleaned) {
    switch (row.officetype.toUpperCase()) {
      case 'HO':
        hoCount++;
        break;
      case 'SO':
        soCount++;
        break;
      case 'BO':
        boCount++;
        break;
    }
  }

  return {
    cleaned,
    stats: {
      totalRows,
      jammuRows,
      skippedNa,
      typoFixed,
      skippedOutsideJammu,
      swappedFixed,
      uniquePincodes: cleaned.length,
      hoCount,
      soCount,
      boCount,
    },
  };
}

export function runGenerateJammuRaw(): void {
  const text = fs.readFileSync(CSV_PATH, 'utf8');
  const { cleaned, stats } = parseAndClean(text);

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(cleaned, null, 2) + '\n');

  console.log('total CSV rows read:', stats.totalRows);
  console.log('Jammu rows after state/district filter:', stats.jammuRows);
  console.log('skipped NA coords:', stats.skippedNa);
  console.log('lat digit-typos corrected (34.x -> 32.x):', stats.typoFixed);
  console.log('skipped outside Jammu region bbox:', stats.skippedOutsideJammu);
  console.log('swapped lat/lng fixed:', stats.swappedFixed);
  console.log('unique pincodes after dedup:', stats.uniquePincodes);
  console.log('HO:', stats.hoCount, 'SO:', stats.soCount, 'BO:', stats.boCount);
}

if (import.meta.main) {
  runGenerateJammuRaw();
}
