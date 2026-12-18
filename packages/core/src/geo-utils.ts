import type { Point, BBox } from './types';

export const EARTH_RADIUS_KM = 6371;
export const EPSILON_KM = 0.001;

export function haversineDistance(a: Point, b: Point): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function isWithinKm(a: Point, b: Point, radiusKm: number): boolean {
  return haversineDistance(a, b) <= radiusKm + EPSILON_KM;
}

export function emptyBBox(): BBox {
  return { minLat: Infinity, maxLat: -Infinity, minLng: Infinity, maxLng: -Infinity };
}

export function expandBbox(bbox: BBox, point: Point): BBox {
  return {
    minLat: Math.min(bbox.minLat, point.lat),
    maxLat: Math.max(bbox.maxLat, point.lat),
    minLng: Math.min(bbox.minLng, point.lng),
    maxLng: Math.max(bbox.maxLng, point.lng),
  };
}

export function bboxFromPoints(points: Point[]): BBox {
  return points.reduce(expandBbox, emptyBBox());
}

export function bboxContains(bbox: BBox, point: Point): boolean {
  return (
    point.lat >= bbox.minLat &&
    point.lat <= bbox.maxLat &&
    point.lng >= bbox.minLng &&
    point.lng <= bbox.maxLng
  );
}

export function pointOnSegmentKm(p: Point, a: Point, b: Point, ref: Point): boolean {
  const cos = Math.cos((ref.lat * Math.PI) / 180);
  const toM = (pt: Point) => ({
    x: (pt.lng - ref.lng) * 111000 * cos,
    y: (pt.lat - ref.lat) * 111000,
  });
  const P = toM(p);
  const A = toM(a);
  const B = toM(b);
  const abx = B.x - A.x;
  const aby = B.y - A.y;
  const apx = P.x - A.x;
  const apy = P.y - A.y;
  const len2 = abx * abx + aby * aby;
  if (len2 === 0) return Math.hypot(apx, apy) <= EPSILON_KM * 1000;
  let t = (apx * abx + apy * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  const closestX = A.x + t * abx;
  const closestY = A.y + t * aby;
  return Math.hypot(P.x - closestX, P.y - closestY) <= EPSILON_KM * 1000;
}

export function overlapPolicy(
  a: { areaKm2: number; priority: number; distanceKm: number; hubId: string },
  b: { areaKm2: number; priority: number; distanceKm: number; hubId: string }
): 'a' | 'b' {
  if (a.areaKm2 < b.areaKm2) return 'a';
  if (a.areaKm2 > b.areaKm2) return 'b';
  if (a.priority !== b.priority) return a.priority < b.priority ? 'a' : 'b';
  if (a.distanceKm !== b.distanceKm) return a.distanceKm < b.distanceKm ? 'a' : 'b';
  return a.hubId <= b.hubId ? 'a' : 'b';
}
