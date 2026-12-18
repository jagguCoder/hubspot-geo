import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { CityRegistry } from '../city-service';
import { ResolveBodySchema } from '../city-service';

export const resolveRoute: FastifyPluginAsync = async (app) => {
  app.post('/resolve', async (req, reply) => {
    const cityService = app.cityService as CityRegistry;

    const parsed = ResolveBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid request body', issues: parsed.error.flatten().fieldErrors });
    }

    const { lat, lng, city } = parsed.data;

    if (!cityService.hasCity(city)) {
      return reply.code(404).send({ error: `Unknown city: ${city}` });
    }

    const result = cityService.resolve(city, { lat, lng });

    return {
      serviceable: result.serviceable,
      ...(result.hubId !== undefined ? { hubId: result.hubId } : {}),
      ...(result.distanceKm !== undefined ? { distanceKm: result.distanceKm } : {}),
      city,
    };
  });
};
