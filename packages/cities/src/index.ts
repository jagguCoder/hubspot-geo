import jammuRaw from './jammu.json' with { type: 'json' };
import { loadCityConfig, CityConfigSchema, HubSchema } from './config';
export type { CityConfig, Hub } from './config';
export { loadCityConfig, CityConfigSchema, HubSchema };
export const jammuConfig = loadCityConfig(jammuRaw);
