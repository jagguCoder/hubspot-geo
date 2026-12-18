import type { HubId, Point, Shape } from './types';

export type HubRecord = {
  id: HubId;
  name?: string;
  shape: Shape;
  priority: number;
  active?: boolean;
  metadata?: Record<string, unknown>;
};

export interface HubSource {
  loadHubs(cityId: string): Promise<HubRecord[]>;
}
