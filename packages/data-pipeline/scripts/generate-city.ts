import fs from 'fs';
import path from 'path';
import {
  parseCsvLine,
  isNumeric,
  normalizeOfficeType,
  type RawRow,
} from './generate-jammu-config';

const OFFICE_RANK: Record<string, number> = { HO: 0, SO: 1, BO: 2 };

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

export interface CityCliArgs {
  state: string;
  district?: string;
  bbox?: { latMin: number; latMax: number; lngMin: number; lngMax: number };
  out: string;
  csv?: string;
}

export interface CityCleanStats {
  totalRows: number;
  matchedRows: number;
  skippedNa: number;
  typoFixed: number;
  skippedOutsideBbox: number;
  swappedFixed: number;
  uniquePincodes: number;
  hoCount: number;
  soCount: number;
  boCount: number;
}

export function parseArgs(argv: string[]): CityCliArgs {
  const args: CityCliArgs = { state: '', out: '' };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--state' && argv[i + 1]) {
      args.state = argv[++i];
    } else if (a === '--district' && argv[i + 1]) {
      args.district = argv[++i];
    } else if (a === '--bbox' && argv[i + 1]) {
      const parts = argv[++i].split(',').map((p) => parseFloat(p.trim()));
      if (parts.length === 4 && parts.every((p) => Number.isFinite(p))) {
        args.bbox = { latMin: parts[0], latMax: parts[1], lngMin: parts[2], lngMax: parts[3] };
      } else {
        throw new Error(`Invalid --bbox: ${argv[i]}. Expected latMin,latMax,lngMin,lngMax`);
      }
    } else if (a === '--out' && argv[i + 1]) {
      args.out = argv[++i];
    } else if (a === '--csv' && argv[i + 1]) {
      args.csv = argv[++i];
    } else if (a === '--help' || a === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  if (!args.state) throw new Error('--state is required');
  if (!args.out) throw new Error('--out is required');
  return args;
}

function printHelp(): void {
  console.log(`
Usage: tsx scripts/generate-city.ts --state <state> [--district <district>] [--bbox latMin,latMax,lngMin,lngMax] --out <path> [--csv <path>]

Generic India city ETL: filter India Post pincode CSV by state/district/bbox and write cleaned hub rows to JSON.

Options:
  --state      State name filter (case-insensitive substring match). Required.
  --district   District name filter (case-insensitive substring match). Optional.
  --bbox       Validation bbox: latMin,latMax,lngMin,lngMax. Rows outside are rejected as outliers. Optional.
  --out        Output JSON path. Required.
  --csv        Input CSV path. Default: packages/data-pipeline/raw/india-pincodes.csv.csv
  --help       Show this help.

Examples:
  # Jammu district (replicates etl:jammu raw step)
  tsx scripts/generate-city.ts --state "Jammu and Kashmir" --district Jammu --bbox 32.3,33.3,74.0,76.0 --out packages/data-pipeline/generated/jammu-raw.json

  # Another district without bbox
  tsx scripts/generate-city.ts --state "Telangana" --district "Adilabad" --out packages/data-pipeline/generated/adilabad-raw.json
`);
}

export function matchesFilter(statename: string, district: string, args: CityCliArgs): boolean {
  const s = statename.trim().toUpperCase();
  const d = district.trim().toUpperCase();
  if (!s.includes(args.state.trim().toUpperCase())) return false;
  if (args.district && !d.includes(args.district.trim().toUpperCase())) return false;
  return true;
}

export function isInBbox(lat: number, lng: number, bbox: { latMin: number; latMax: number; lngMin: number; lngMax: number }): boolean {
  return lat >= bbox.latMin && lat <= bbox.latMax && lng >= bbox.lngMin && lng <= bbox.lngMax;
}

/** Correct a +2 latitude digit typo when the corrected lat falls inside the bbox. */
export function correctLatTypoToBbox(lat: number, lng: number, bbox: { latMin: number; latMax: number; lngMin: number; lngMax: number }): { lat: number; fixed: boolean } {
  if (isInBbox(lat, lng, bbox)) return { lat, fixed: false };
  const corrected = lat - 2;
  if (isInBbox(corrected, lng, bbox)) return { lat: corrected, fixed: true };
  return { lat, fixed: false };
}

export function parseAndCleanCity(csvText: string, args: CityCliArgs): { cleaned: RawRow[]; stats: CityCleanStats } {
  const lines = csvText.split(/\r?\n/).filter((l) => l.length > 0);

  let totalRows = 0;
  let matchedRows = 0;
  let skippedNa = 0;
  let typoFixed = 0;
  let skippedOutsideBbox = 0;
  let swappedFixed = 0;

  const byPin = new Map<string, RawRow[]>();
  const bbox = args.bbox;

  for (let r = 1; r < lines.length; r++) {
    totalRows++;
    const fields = parseCsvLine(lines[r]);
    if (fields.length <= I_LAT) continue;
    const statename = fields[I_STATE];
    const district = fields[I_DISTRICT];
    if (!matchesFilter(statename, district, args)) continue;
    matchedRows++;

    const latRaw = fields[I_LAT];
    const lngRaw = fields[I_LNG];
    if (!isNumeric(latRaw) || !isNumeric(lngRaw)) {
      skippedNa++;
      continue;
    }
    let lat = parseFloat(latRaw);
    let lng = parseFloat(lngRaw);

    let swapped = false;
    if (bbox) {
      // Lat/lng swap heuristic: latitude value in longitude range (India-wide)
      if (lat >= 68 && lat <= 98 && lng >= 6 && lng <= 38) {
        [lat, lng] = [lng, lat];
        swapped = true;
        swappedFixed++;
      }
      // Digit-typo correction: if outside bbox but lat-2 lands inside, fix it
      const { lat: correctedLat, fixed: typoCorrected } = correctLatTypoToBbox(lat, lng, bbox);
      if (typoCorrected) {
        lat = correctedLat;
        typoFixed++;
      }
      if (!isInBbox(lat, lng, bbox)) {
        skippedOutsideBbox++;
        continue;
      }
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
      case 'HO': hoCount++; break;
      case 'SO': soCount++; break;
      case 'BO': boCount++; break;
    }
  }

  return {
    cleaned,
    stats: {
      totalRows,
      matchedRows,
      skippedNa,
      typoFixed,
      skippedOutsideBbox,
      swappedFixed,
      uniquePincodes: cleaned.length,
      hoCount,
      soCount,
      boCount,
    },
  };
}

export function runGenerateCity(args: CityCliArgs): void {
  const csvPath = args.csv ?? path.join(process.cwd(), 'packages/data-pipeline/raw/india-pincodes.csv.csv');
  const text = fs.readFileSync(csvPath, 'utf8');
  const { cleaned, stats } = parseAndCleanCity(text, args);

  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify(cleaned, null, 2) + '\n');

  console.log('total CSV rows read:', stats.totalRows);
  console.log('matched rows (state/district filter):', stats.matchedRows);
  console.log('skipped NA coords:', stats.skippedNa);
  console.log('lat digit-typos corrected:', stats.typoFixed);
  console.log('skipped outside bbox:', stats.skippedOutsideBbox);
  console.log('swapped lat/lng fixed:', stats.swappedFixed);
  console.log('unique pincodes after dedup:', stats.uniquePincodes);
  console.log('HO:', stats.hoCount, 'SO:', stats.soCount, 'BO:', stats.boCount);
  console.log('written to:', args.out);
}

if (process.argv[1] && process.argv[1].includes('generate-city')) {
  try {
    const args = parseArgs(process.argv);
    runGenerateCity(args);
  } catch (e) {
    console.error('Error:', e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
