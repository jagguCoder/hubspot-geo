import { z } from 'zod';

const PointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const CircleSchema = z.object({
  type: z.literal('circle'),
  center: PointSchema,
  radiusKm: z.number().positive(),
});

const PolygonSchema = z.object({
  type: z.literal('polygon'),
  geojson: z.object({
    type: z.literal('Polygon'),
    coordinates: z.array(z.array(z.array(z.number()))),
  }),
});

const HexagonSchema = z.object({
  type: z.literal('hexagon'),
  center: PointSchema,
  radiusKm: z.number().positive(),
});

export const HubSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  priority: z.number().int(),
  active: z.boolean().default(true),
  shape: z.discriminatedUnion('type', [CircleSchema, PolygonSchema, HexagonSchema]),
});

export const CityConfigSchema = z.object({
  city: z.string().min(1),
  country: z.string().min(1),
  jammuCityOnly: z.boolean().default(true),
  hubs: z.array(HubSchema),
});

export type CityConfig = z.infer<typeof CityConfigSchema>;
export type Hub = z.infer<typeof HubSchema>;

export function loadCityConfig(data: unknown): CityConfig {
  return CityConfigSchema.parse(data);
}
