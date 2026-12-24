// A small plain-pg pool for proxy.ts, which cannot load the app's server-only database module.
import pg from "pg";

const globalForProxy = globalThis as unknown as { proxyPool?: pg.Pool };

export function proxyPool(): pg.Pool {
  globalForProxy.proxyPool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2, idleTimeoutMillis: 10_000 });
  return globalForProxy.proxyPool;
}
