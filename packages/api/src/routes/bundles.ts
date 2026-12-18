import { FastifyPluginAsync } from 'fastify';
import fs from 'fs';
import path from 'path';
import type { CityRegistry } from '../city-service';

export const bundlesRoute: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { city: string } }>('/bundles/:city', async (req, reply) => {
    const cityService = app.cityService as CityRegistry;
    const city = req.params.city;

    if (!cityService.hasCity(city)) {
      return reply.code(404).send({ error: `Unknown city: ${city}` });
    }

    const bundlePath = path.join(process.cwd(), 'packages/cities/generated', `${city}.bundle.json`);
    let bundle: unknown;
    try {
      bundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));
    } catch {
      return reply.code(404).send({ error: `Bundle not found for city: ${city}` });
    }

    const bundleObj = bundle as { version?: string };
    const etag = `"${bundleObj.version ?? ''}"`;

    if (req.headers['if-none-match'] === etag) {
      return reply.code(304).send();
    }

    reply.header('ETag', etag);
    reply.header('Cache-Control', 'public, max-age=31536000, immutable');
    return reply.send(bundle);
  });
};
