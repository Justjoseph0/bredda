import "server-only";
import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { recordConnection, recordQuery } from "@/lib/perf";
import { QUERY_TIMEOUT_MS, guardPool } from "@/lib/db-pool";

type QueryFn = (...args: unknown[]) => unknown;

function sqlOf(args: unknown[]): string {
  const first = args[0] as string | { text?: string } | undefined;
  return typeof first === "string" ? first : (first?.text ?? "");
}

function timed(fn: QueryFn, args: unknown[]): unknown {
  const sql = sqlOf(args);
  const start = performance.now();
  const result = fn(...args);
  if (result && typeof (result as Promise<unknown>).then === "function") {
    const done = () => recordQuery(sql, performance.now() - start);
    (result as Promise<unknown>).then(done, done);
  }
  return result;
}

/**
 * Counts and times every round trip to Postgres (including BEGIN and COMMIT) and every
 * new connection, for the [perf] log lines. Timing is recorded in the caller's context:
 * pg's internal queues lose that context, so the pool methods are wrapped, not the client.
 */
function instrument(pool: pg.Pool) {
  const max = pool.options.max ?? 10;
  const willOpenConnection = () => pool.idleCount === 0 && pool.totalCount < max;
  let insidePoolQuery = false;

  const originalQuery = pool.query.bind(pool) as QueryFn;
  (pool as unknown as { query: QueryFn }).query = (...args: unknown[]) => {
    if (willOpenConnection()) recordConnection();
    insidePoolQuery = true;
    try {
      return timed(originalQuery, args);
    } finally {
      insidePoolQuery = false;
    }
  };

  // Transactions check out a client and run several statements on it.
  const originalConnect = pool.connect.bind(pool) as (...args: unknown[]) => unknown;
  (pool as unknown as { connect: (...args: unknown[]) => unknown }).connect = (...args: unknown[]) => {
    if (insidePoolQuery || args.length > 0) return originalConnect(...args);
    if (willOpenConnection()) recordConnection();
    return (originalConnect() as Promise<pg.PoolClient>).then((client) => {
      const q = client.query.bind(client) as QueryFn;
      const wrapped = ((...a: unknown[]) => timed(q, a)) as unknown as pg.PoolClient["query"];
      return new Proxy(client, { get: (t, k) => (k === "query" ? wrapped : Reflect.get(t, k, t)) });
    });
  };
}

function createClient() {
  if (process.env.PERF_LOG !== "0") console.log(`[db] database client created (pid ${process.pid})`);
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    // pg closes idle connections after 10s by default, so a farmer who pauses between taps
    // paid for a new connection (TCP + TLS + login: several round trips to Neon) each time.
    // Keep them for 5 minutes, which is also when Neon suspends an idle database.
    idleTimeoutMillis: 5 * 60_000,
    // Fail fast instead of hanging if Neon cannot be reached.
    connectionTimeoutMillis: 10_000,
    // No answer in time: the connection is dropped instead of waiting forever (db-pool.ts).
    query_timeout: QUERY_TIMEOUT_MS,
    // A few connections per server instance is plenty; Neon's pooler handles the rest.
    max: 5,
    keepAlive: true,
  });

  // Never hand out a connection the network has dropped (see db-pool.ts), then count and time.
  guardPool(pool, "app");
  instrument(pool);
  return new PrismaClient({ adapter: new PrismaPg(pool) });
}

// One client (and one connection pool) per server process. Next.js can load this module
// more than once in production (measured: 2 clients in one process), and in development it
// reloads modules on every change, so the client always lives on globalThis.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = (globalForPrisma.prisma ??= createClient());
