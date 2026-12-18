import Fastify, { FastifyInstance } from 'fastify';
import fs from 'fs';
import path from 'path';
import { resolveRoute } from './routes/resolve';
import { hubsRoute } from './routes/hubs';
import { bundlesRoute } from './routes/bundles';
import { loadJammuCityRegistry, type CityRegistry } from './city-service';

declare module 'fastify' {
  interface FastifyInstance {
    cityService: CityRegistry;
  }
}

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: false });

  // JSON body parser: malformed JSON -> 400.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    const s = typeof body === 'string' ? body : Buffer.from(body).toString('utf8');
    try {
      done(null, JSON.parse(s));
    } catch {
      const err = new Error('Invalid JSON');
      (err as unknown as { statusCode?: number }).statusCode = 400;
      done(err);
    }
  });

  // Bootstrap the MVP city registry from the generated Zod-validated config.
  const cityService: CityRegistry = loadJammuCityRegistry();
  app.decorate('cityService', cityService);

  // Root health endpoint.
  app.get('/health', async () => {
    const cities = cityService.listCities();
    const hubCounts: Record<string, { total: number; active: number }> = {};
    const bundleVersions: Record<string, string> = {};
    for (const cityId of cities) {
      const counts = cityService.getHubCounts(cityId);
      if (counts) hubCounts[cityId] = counts;
      try {
        const bundlePath = path.join(process.cwd(), 'packages/cities/generated', `${cityId}.bundle.json`);
        const bundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8')) as { version?: string };
        if (bundle.version) bundleVersions[cityId] = bundle.version;
      } catch {
        // no bundle file for this city; skip
      }
    }
    return { status: 'ok', cities, hubCounts, bundleVersions };
  });

  app.register(resolveRoute, { prefix: '/api/v1' });
  app.register(hubsRoute, { prefix: '/api/v1' });
  app.register(bundlesRoute, { prefix: '/api/v1' });

  return app;
}
