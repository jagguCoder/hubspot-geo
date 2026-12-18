# @hubspot-geo/data-pipeline

ETL pipeline: India Post Pincode CSV → Jammu city config (`jammu.json`) → precomputed bundle (`jammu.bundle.json`).

## Input

- `raw/india-pincodes.csv.csv` — India Post Pincode directory (GODL-India; attribution required).
- Filter: state = JAMMU AND KASHMIR / LADAKH, district = JAMMU.
- Coordinate validation: Jammu region bbox lat [32.3, 33.3], lng [74.0, 76.0].
- Out-of-region rows rejected as `skipped_outside_jammu` (catches Deoli, Mandal, Chak Chimna, lat typos).
- Lat/lng swap correction + digit-typo correction (34.x → 32.x via override table).
- Dedup by pincode: HO > SO > BO, Delivery > Non-Delivery.

## Commands (run from repo root)

```bash
# 1. Clean raw CSV → packages/data-pipeline/generated/jammu-raw.json
npm run etl:jammu:raw

# 2. Raw config → packages/cities/generated/jammu.json (Zod-validated)
npm run etl:jammu:hubs

# Both steps together
npm run etl:jammu

# 3. City config → precomputed bundle (packages/cities/generated/jammu.bundle.json)
npm run bundle:jammu

# All bundles (currently Jammu only)
npm run bundle:all
```

## Output stats

```
total CSV rows read: 165627
Jammu rows after state/district filter: 199
skipped NA coords: 1
lat digit-typos corrected (34.x -> 32.x): 2
skipped outside Jammu region bbox: 11
unique pincodes after dedup: 43
HO: 2  SO: 41  BO: 0
generated hub count: 43
active hubs: 34  inactive hubs: 9
```

## Targeting another city

The pipeline is data-driven, not code-driven. To target another city:

### Option 1: Generic city ETL CLI (`generate-city.ts`)

```bash
# Filter by state + district + bbox, write cleaned hubs to JSON
npm run tsx -- scripts/data-pipeline/scripts/generate-city.ts \
  --state "Telangana" --district "Adilabad" \
  --bbox 18.0,20.0,78.0,80.0 \
  --out packages/data-pipeline/generated/adilabad-raw.json
```

Options:
- `--state <state>` — State name filter (case-insensitive substring). Required.
- `--district <district>` — District name filter (case-insensitive substring). Optional.
- `--bbox <latMin,latMax,lngMin,lngMax>` — Validation bbox; rows outside are rejected as outliers. Optional.
- `--out <path>` — Output JSON path. Required.
- `--csv <path>` — Input CSV path. Default: `packages/data-pipeline/raw/india-pincodes.csv.csv`

### Option 2: Jammu-specific (existing)

```bash
npm run etl:jammu   # → packages/data-pipeline/generated/jammu-raw.json
npm run etl:jammu:hubs  # → packages/cities/generated/jammu.json (Zod-validated)
```

For any city, after generating the raw JSON, run `npm run bundle:jammu` (adapted) or `buildBundle()` from `@votax572002/hubspot-geo-core` to produce a precomputed bundle.

No core code changes needed — city configs are data, not code.

