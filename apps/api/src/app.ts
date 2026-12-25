import type pg from "pg";
import type { Config } from "./config.js";
import { bearerAuth, createBaseApp, finish, perMinute } from "./lib/http.js";
import { idempotency } from "./lib/idempotency.js";
import { createMetrics, type Metrics } from "./lib/metrics.js";
import { ApiKeyRepository } from "./modules/auth/repository.js";
import { ClientRepository } from "./modules/clients/repository.js";
import { clientRoutes } from "./modules/clients/routes.js";
import { healthRoutes } from "./modules/health/routes.js";
import { NoteRepository } from "./modules/notes/repository.js";
import { noteRoutes } from "./modules/notes/routes.js";

export interface AppDeps {
  config: Config;
  pool: pg.Pool;
  metrics?: Metrics;
  /** True once shutdown has begun, so readiness fails while in-flight requests drain. */
  isShuttingDown?: () => boolean;
}

/** Composition root: wires modules together. HTTP lives in routes, logic in services, SQL in repositories. */
export function buildApp({ config, pool, metrics = createMetrics(), isShuttingDown = () => false }: AppDeps) {
  const app = createBaseApp({
    logLevel: config.LOG_LEVEL,
    trustProxy: config.TRUST_PROXY,
    corsOrigins: config.CORS_ORIGINS,
    httpDuration: metrics.httpDuration,
  });
  const keys = new ApiKeyRepository(pool);
  const authenticate = bearerAuth((k) => keys.findActiveId(k));
  const limit = perMinute(config.WRITE_RATE_LIMIT_PER_MINUTE, (_req, res) => `key:${res.locals.apiKeyId}`);
  const idempotent = idempotency(pool);
  const clients = new ClientRepository(pool);

  app.use(healthRoutes({ metrics, isShuttingDown, ping: () => pool.query("SELECT 1") }));
  app.use(perMinute(config.RATE_LIMIT_PER_MINUTE));
  app.use(clientRoutes({ repo: clients, authenticate, idempotent }));
  app.use(noteRoutes({ repo: new NoteRepository(pool), clients, metrics, authenticate, limit, idempotent }));
  return finish(app);
}
