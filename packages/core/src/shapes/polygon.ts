import type { Point, BBox, Shape } from '../types';
import { bboxFromPoints, emptyBBox, pointOnSegmentKm } from '../geo-utils';

type GeoJSONPolygon = { type: 'Polygon'; coordinates: number[][][] };

export type { GeoJSONPolygon };

export class PolygonShape implements Shape {
  constructor(public readonly geojson: GeoJSONPolygon) {}

  private get points(): Point[] {
    return this.geojson.coordinates[0].map(([lng, lat]) => ({ lat, lng }));
  }

  contains(point: Point): boolean {
    const pts = this.points;
    const ref = pts[0] ?? point;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (pointOnSegmentKm(point, a, b, ref)) return true;
    }
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].lng;
      const yi = pts[i].lat;
      const xj = pts[j].lng;
      const yj = pts[j].lat;
      const intersect = yi > point.lat !== yj > point.lat && point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  bbox(): BBox {
    const pts = this.points;
    if (pts.length === 0) return emptyBBox();
    return bboxFromPoints(pts);
  }

  areaKm2(): number {
    const pts = this.points;
    if (pts.length < 3) return 0;
    let area = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      area += pts[j].lng * pts[i].lat - pts[i].lng * pts[j].lat;
    }
    const meanLat = pts.reduce((s, p) => s + p.lat, 0) / pts.length;
    const deg2kmLat = 111;
    const deg2kmLng = 111 * Math.cos((meanLat * Math.PI) / 180);
    return (Math.abs(area) / 2) * deg2kmLat * deg2kmLng;
  }
}
