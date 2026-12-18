import { FastifyPluginAsync } from 'fastify';
import type { CityRegistry } from '../city-service';

interface HubsQuery {
  city?: string;
  includeInactive?: string;
}

export const hubsRoute: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: HubsQuery }>('/hubs', async (req, reply) => {
    const cityService = app.cityService as CityRegistry;
    const city = req.query.city ?? 'jammu';
    if (!cityService.hasCity(city)) {
      return reply.code(404).send({ error: `Unknown city: ${city}` });
    }
    const config = cityService.getCityConfig(city);
    if (!config) {
      return reply.code(404).send({ error: `Unknown city: ${city}` });
    }
    const includeInactive = req.query.includeInactive === 'true';
    const excludeInactive = req.query.includeInactive === 'false';
    const hubs = excludeInactive
      ? config.hubs.filter((h) => h.active !== false)
      : config.hubs;
    return {
      city,
      count: hubs.length,
      activeCount: config.hubs.filter((h) => h.active !== false).length,
      hubs: hubs.map((h) => ({
        id: h.id,
        name: h.name,
        shape: h.shape,
        priority: h.priority,
        active: h.active !== false,
      })),
    };
  });
};
