import type { BBox, HubId, Point, Shape } from './types';
import { EPSILON_KM, overlapPolicy } from './geo-utils';

const EPSILON_DEG = 1e-9;

export function cellIndex(coord: number, cellSize: number): number {
  return Math.floor(coord / cellSize);
}

export function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

export interface SpatialIndex {
  query(bbox: BBox): HubId[];
  insert(hubId: HubId, shape: Shape): void;
  remove(hubId: HubId): void;
  clear(): void;
}

export class GridIndex implements SpatialIndex {
  private cells = new Map<string, Set<HubId>>();
  private shapes = new Map<HubId, Shape>();
  private hubCells = new Map<HubId, string[]>();
  private readonly cellSize: number;

  constructor(cellSize = 0.05) {
    this.cellSize = cellSize;
  }

  private cellsForBBox(bbox: BBox): string[] {
    const keys = new Set<string>();
    const minCol = cellIndex(bbox.minLng - EPSILON_DEG, this.cellSize);
    const maxCol = cellIndex(bbox.maxLng + EPSILON_DEG, this.cellSize);
    const minRow = cellIndex(bbox.minLat - EPSILON_DEG, this.cellSize);
    const maxRow = cellIndex(bbox.maxLat + EPSILON_DEG, this.cellSize);
    for (let col = minCol; col <= maxCol; col++) {
      for (let row = minRow; row <= maxRow; row++) {
        keys.add(cellKey(col, row));
      }
    }
    return Array.from(keys);
  }

  query(bbox: BBox): HubId[] {
    const found = new Set<HubId>();
    for (const key of this.cellsForBBox(bbox)) {
      const cell = this.cells.get(key);
      if (cell) {
        for (const hubId of cell) {
          found.add(hubId);
        }
      }
    }
    return Array.from(found);
  }

  insert(hubId: HubId, shape: Shape): void {
    this.shapes.set(hubId, shape);
    const keys = this.cellsForBBox(shape.bbox());
    this.hubCells.set(hubId, keys);
    for (const key of keys) {
      let cell = this.cells.get(key);
      if (!cell) {
        cell = new Set();
        this.cells.set(key, cell);
      }
      cell.add(hubId);
    }
  }

  remove(hubId: HubId): void {
    this.shapes.delete(hubId);
    const keys = this.hubCells.get(hubId) ?? [];
    for (const key of keys) {
      const cell = this.cells.get(key);
      if (cell) {
        cell.delete(hubId);
        if (cell.size === 0) {
          this.cells.delete(key);
        }
      }
    }
    this.hubCells.delete(hubId);
  }

  clear(): void {
    this.cells.clear();
    this.shapes.clear();
    this.hubCells.clear();
  }

  getShape(hubId: HubId): Shape | undefined {
    return this.shapes.get(hubId);
  }

  static fromPrecomputed(
    cellSize: number,
    cells: Record<string, string[]>,
    shapes: Map<HubId, Shape>
  ): GridIndex {
    const index = new GridIndex(cellSize);
    index.cells = new Map();
    index.hubCells = new Map();
    index.shapes = new Map(shapes);
    for (const [key, hubIds] of Object.entries(cells)) {
      index.cells.set(key, new Set(hubIds));
    }
    for (const hubId of shapes.keys()) {
      const keys: string[] = [];
      for (const [key, ids] of index.cells) {
        if (ids.has(hubId)) keys.push(key);
      }
      index.hubCells.set(hubId, keys);
    }
    return index;
  }
}
