export type Point = { lat: number; lng: number };

export type BBox = { minLat: number; maxLat: number; minLng: number; maxLng: number };

export type HubId = string;

export interface Shape {
  contains(point: Point): boolean;
  bbox(): BBox;
  areaKm2(): number;
}
