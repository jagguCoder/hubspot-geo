import type { Point, BBox, Shape } from '../types';
import { haversineDistance, EPSILON_KM, bboxFromPoints } from '../geo-utils';

export class CircleShape implements Shape {
  constructor(public center: Point, public radiusKm: number) {}

  contains(point: Point): boolean {
    return haversineDistance(this.center, point) <= this.radiusKm + EPSILON_KM;
  }

  bbox(): BBox {
    const degLat = this.radiusKm / 111;
    const degLng = this.radiusKm / (111 * Math.cos((this.center.lat * Math.PI) / 180));
    return {
      minLat: this.center.lat - degLat,
      maxLat: this.center.lat + degLat,
      minLng: this.center.lng - degLng,
      maxLng: this.center.lng + degLng,
    };
  }

  areaKm2(): number {
    return Math.PI * this.radiusKm ** 2;
  }
}
