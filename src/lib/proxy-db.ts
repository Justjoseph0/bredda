// A small plain-pg pool for proxy.ts, which cannot load the app's server-only database module.
import pg from "pg";
import { QUERY_TIMEOUT_MS, guardPool } from "./db-pool";

const globalForProxy = globalThis as unknown as { proxyPool?: pg.Pool };

export function proxyPool(): pg.Pool {
  globalForProxy.proxyPool ??= guardPool(
    new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 2,
      // Kept like the app's connections: a new one costs several round trips to Neon on every
      // admin page (measured about 1 to 3 seconds from Nigeria in development).
      idleTimeoutMillis: 5 * 60_000,
      connectionTimeoutMillis: 10_000,
      // No answer in time: the connection is dropped instead of waiting forever (db-pool.ts).
      query_timeout: QUERY_TIMEOUT_MS,
      keepAlive: true,
    }),
    "proxy",
  );
  return globalForProxy.proxyPool;
}
