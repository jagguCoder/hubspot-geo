import type { Point, BBox, Shape } from '../types';
import { emptyBBox } from '../geo-utils';

export class HexagonShape implements Shape {
  constructor(public center: Point, public radiusKm: number) {}

  contains(_point: Point): boolean {
    return false;
  }

  bbox(): BBox {
    return emptyBBox();
  }

  areaKm2(): number {
    return 0;
  }
}
