import fs from 'fs';
import path from 'path';
import { CityConfigSchema, type CityConfig, type Hub } from '@hubspot-geo/cities';

type Point = { lat: number; lng: number };

const ROOT = path.resolve(process.cwd(), 'packages');
const RAW_PATH = path.join(ROOT, 'data-pipeline/generated/jammu-raw.json');
const OUT_PATH = path.join(ROOT, 'cities/generated/jammu.json');
const OVERRIDES_PATH = path.join(ROOT, 'cities/overrides/jammu.overrides.json');

// Jammu city core: hubs inside are active for the MVP; hubs outside are kept
// in the config with active: false for later district expansion.
const JAMMU_CITY_LAT_MIN = 32.55;
const JAMMU_CITY_LAT_MAX = 32.85;
const JAMMU_CITY_LNG_MIN = 74.70;
const JAMMU_CITY_LNG_MAX = 75.05;

const DEFAULT_JAMMU_CITY_ONLY = true;

const OFFICE_RANK: Record<string, number> = { HO: 0, SO: 1, BO: 2 };

export function normalizeOfficeType(officetype: string): string {
  const t = officetype.trim().toUpperCase();
  if (t === 'PO') return 'SO';
  return t;
}

export function priorityFor(officetype: string): number {
  const t = normalizeOfficeType(officetype);
  if (t === 'HO') return 1;
  if (t === 'SO') return 2;
  return 3;
}

export function defaultRadiusKm(officetype: string): number {
  const t = normalizeOfficeType(officetype);
  if (t === 'HO') return 10;
  if (t === 'SO') return 7;
  return 5;
}

export function isInJammuCityCore(lat: number, lng: number): boolean {
  return (
    lat >= JAMMU_CITY_LAT_MIN && lat <= JAMMU_CITY_LAT_MAX &&
    lng >= JAMMU_CITY_LNG_MIN && lng <= JAMMU_CITY_LNG_MAX
  );
}

export interface OverrideEntry {
  pin: string;
  name: string;
  lat: number;
  lng: number;
  reason: string;
}

export interface OverridesFile {
  city: string;
  source?: string;
  overrides: Record<string, OverrideEntry>;
}

export function loadOverrides(overridesPath: string): OverridesFile {
  return JSON.parse(fs.readFileSync(overridesPath, 'utf8')) as OverridesFile;
}

export interface HubInput {
  pincode: string;
  officename: string;
  officetype: string;
  latitude: number;
  longitude: number;
}

export function buildHub(
  row: HubInput,
  overrides: Map<string, OverrideEntry>
): { hub: Hub; overrideApplied?: OverrideEntry; typoCorrected: boolean } {
  let lat = row.latitude;
  let lng = row.longitude;
  let typoCorrected = false;
  let overrideApplied: OverrideEntry | undefined;

  const override = overrides.get(row.pincode);
  if (override) {
    lat = override.lat;
    lng = override.lng;
    overrideApplied = override;
  } else if (lat >= 34.0 && lat <= 35.5 && lng >= 74.0 && lng <= 75.5) {
    lat = lat - 2;
    typoCorrected = true;
  }

  const officetype = normalizeOfficeType(row.officetype);
  const hub: Hub = {
    id: row.pincode,
    name: row.officename || row.pincode,
    priority: priorityFor(officetype),
    active: isInJammuCityCore(lat, lng),
    shape: {
      type: 'circle',
      center: { lat, lng },
      radiusKm: defaultRadiusKm(officetype),
    },
  };
  return { hub, overrideApplied, typoCorrected };
}

export function dedupeIdenticalCenters(hubs: Hub[]): { hubs: Hub[]; collapsed: number } {
  const byCenter = new Map<string, Hub[]>();
  for (const hub of hubs) {
    const center = shapeCenter(hub.shape);
    const key = `${center.lat}|${center.lng}`;
    const arr = byCenter.get(key) ?? [];
    arr.push(hub);
    byCenter.set(key, arr);
  }

  const result: Hub[] = [];
  let collapsed = 0;
  for (const [key, group] of byCenter) {
    group.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.id.localeCompare(b.id);
    });
    const primary = group[0];
    result.push(primary);
    for (let i = 1; i < group.length; i++) {
      const duplicate = { ...group[i], active: false };
      result.push(duplicate);
      collapsed++;
      console.log(
        `dedupe: center ${key} kept primary ${primary.id} (${primary.name}, priority ${primary.priority}); ` +
          `marked ${group[i].id} (${group[i].name}) inactive (duplicate center)`
      );
    }
  }
  result.sort((a, b) => a.id.localeCompare(b.id));
  return { hubs: result, collapsed };
}

function shapeCenter(shape: Hub['shape']): Point {
  if (shape.type === 'circle' || shape.type === 'hexagon') return shape.center;
  const ring = shape.geojson?.coordinates?.[0]?.[0];
  return ring ? { lat: ring[1], lng: ring[0] } : { lat: 0, lng: 0 };
}

export interface BuildStats {
  totalRows: number;
  overridesApplied: number;
  typoCorrected: number;
  dedupeCollapsed: number;
  hubCount: number;
  activeCount: number;
  inactiveCount: number;
  ho: number;
  so: number;
  bo: number;
}

export function runBuildJammuHubs(
  rawPath: string = RAW_PATH,
  overridesPath: string = OVERRIDES_PATH,
  outPath: string = OUT_PATH
): { config: CityConfig; stats: BuildStats } {
  const raw = JSON.parse(fs.readFileSync(rawPath, 'utf8')) as Array<HubInput>;
  const overridesFile = loadOverrides(overridesPath);
  const overrides = new Map<string, OverrideEntry>();
  for (const [pin, entry] of Object.entries(overridesFile.overrides)) {
    overrides.set(pin, entry);
  }

  let overridesApplied = 0;
  let typoCorrected = 0;

  const built = raw.map((row) => {
    const { hub, overrideApplied, typoCorrected: fixed } = buildHub(row, overrides);
    if (overrideApplied) {
      overridesApplied++;
      console.log(
        `override applied: ${row.pincode} (${row.officename}) ${row.latitude},${row.longitude} -> ` +
          `${overrideApplied.lat},${overrideApplied.lng} [${overrideApplied.reason}]`
      );
    }
    if (fixed) {
      typoCorrected++;
      console.log(
        `typo corrected: ${row.pincode} (${row.officename}) lat ${row.latitude} -> ${shapeCenter(hub.shape).lat}`
      );
    }
    return hub;
  });

  const { hubs, collapsed } = dedupeIdenticalCenters(built);

  const config = CityConfigSchema.parse({
    city: 'Jammu',
    country: 'India',
    jammuCityOnly: DEFAULT_JAMMU_CITY_ONLY,
    hubs,
  }) as CityConfig;

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(config, null, 2) + '\n');

  let ho = 0;
  let so = 0;
  let bo = 0;
  let active = 0;
  let inactive = 0;
  for (const hub of config.hubs) {
    switch (hub.priority) {
      case 1:
        ho++;
        break;
      case 2:
        so++;
        break;
      case 3:
        bo++;
        break;
    }
    if (hub.active) active++;
    else inactive++;
  }

  const stats: BuildStats = {
    totalRows: raw.length,
    overridesApplied,
    typoCorrected,
    dedupeCollapsed: collapsed,
    hubCount: config.hubs.length,
    activeCount: active,
    inactiveCount: inactive,
    ho,
    so,
    bo,
  };

  console.log('generated hub count:', stats.hubCount);
  console.log('active hubs:', stats.activeCount, 'inactive hubs:', stats.inactiveCount);
  console.log('overrides applied:', stats.overridesApplied);
  console.log('typo corrected (fallback):', stats.typoCorrected);
  console.log('duplicate centers collapsed:', stats.dedupeCollapsed);
  console.log('HO hubs:', stats.ho, 'SO hubs:', stats.so, 'BO hubs:', stats.bo);

  return { config, stats };
}

runBuildJammuHubs();
