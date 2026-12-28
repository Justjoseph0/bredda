// Keeps a pg pool working when the network drops its connections: a laptop changing Wi-Fi, or
// Neon closing connections when it suspends an idle database. Used by the app's pool (db.ts) and
// the proxy's pool (proxy-db.ts). No server-only import: proxy.ts loads it too.
import type pg from "pg";

/** A connection unused for longer than this is checked before it is handed out again. */
export const CHECK_AFTER_IDLE_MS = Number(process.env.DB_CHECK_AFTER_IDLE_MS) || 30_000;
// A healthy connection answers SELECT 1 in milliseconds on Vercel (about 0.3 s from Nigeria in development).
const CHECK_TIMEOUT_MS = 2_000;
/**
 * Pass as the pool's query_timeout: a query with no answer by then fails and its connection is
 * thrown away, instead of waiting forever on a connection the network silently dropped.
 */
export const QUERY_TIMEOUT_MS = Number(process.env.DB_QUERY_TIMEOUT_MS) || 15_000;

/** Errors that mean the connection or the network failed, not the query. */
export function isConnectionError(e: unknown): boolean {
  const err = e as { code?: string; message?: string } | null;
  if (!err) return false;
  if (["EADDRNOTAVAIL", "ECONNRESET", "EPIPE", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "57P01"].includes(err.code ?? "")) {
    return true;
  }
  return /Connection terminated|connection error|not queryable|timeout exceeded when trying to connect|Query read timeout|Connection check timed out/i.test(err.message ?? "");
}

function check(client: pg.PoolClient): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    client.query("SELECT 1").then(() => undefined),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Connection check timed out")), CHECK_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timer));
}

type ConnectCallback = (err: Error | undefined, client?: pg.PoolClient, done?: (release?: unknown) => void) => void;

/**
 * 1. A connection that dies while idle is logged and dropped, never an uncaught exception
 *    (pg emits "error" on the pool, and with no listener Node stops the process).
 * 2. A connection idle for more than 30 seconds runs `SELECT 1` before it is handed out. If that
 *    fails, it is thrown away and a fresh one is opened, so a page never gets a dead connection.
 *    Nothing is sent twice: the page's own query has not been sent yet.
 * 3. A plain read (one SELECT, outside a transaction) that fails because the connection failed is
 *    tried once more on a fresh connection. Reads only: a write is never sent twice.
 */
export function guardPool(pool: pg.Pool, name: string): pg.Pool {
  pool.on("error", (err) => {
    console.warn(`[db] ${name}: an idle connection failed and was dropped (${(err as { code?: string }).code ?? err.message})`);
  });
  const lastUsed = new WeakMap<pg.PoolClient, number>();
  const idle = new Set<pg.PoolClient>();
  // Closed here but maybe not yet removed by pg: never handed out again.
  const dropped = new WeakSet<pg.PoolClient>();
  const destroy = (client: pg.PoolClient) => {
    dropped.add(client);
    (client as unknown as { connection?: { stream?: { destroy(): void } } }).connection?.stream?.destroy();
  };
  // One dead connection means the network changed, so the other idle ones are dead too: close them
  // all now rather than finding out one by one (each costing a timeout).
  const dropIdle = () => {
    for (const client of idle) destroy(client);
    idle.clear();
  };
  pool.on("acquire", (client: pg.PoolClient) => idle.delete(client));
  pool.on("remove", (client: pg.PoolClient) => idle.delete(client));
  pool.on("release", (err: unknown, client: pg.PoolClient) => {
    lastUsed.set(client, Date.now());
    if (err && isConnectionError(err)) {
      // pg closes a broken connection politely and serves no one else until that finishes, which on
      // a connection the network dropped silently takes minutes. Close it at once instead.
      destroy(client);
      dropIdle();
    } else idle.add(client);
  });

  const original = pool.connect.bind(pool) as () => Promise<pg.PoolClient>;
  const checked = async (): Promise<pg.PoolClient> => {
    // At most one try per connection the pool can hold, then whatever it gives.
    for (let i = 0; i <= (pool.options.max ?? 10); i++) {
      const client = await original();
      if (dropped.has(client)) {
        client.release(new Error("Connection terminated: dropped after a network change"));
        continue;
      }
      const since = lastUsed.get(client);
      if (since === undefined || Date.now() - since < CHECK_AFTER_IDLE_MS) return client;
      try {
        await check(client);
        return client;
      } catch (e) {
        client.release(e instanceof Error ? e : new Error(String(e))); // closes it, and the other idle ones
        console.warn(`[db] ${name}: a stale connection was replaced (${(e as { code?: string }).code ?? (e as Error).message})`);
      }
    }
    return original();
  };

  const originalQuery = pool.query.bind(pool) as (...args: unknown[]) => Promise<unknown>;
  (pool as unknown as { query: (...args: unknown[]) => unknown }).query = (...args: unknown[]) => {
    if (typeof args[args.length - 1] === "function") return originalQuery(...args); // callback form: as is
    return originalQuery(...args).catch((e: unknown) => {
      if (!isConnectionError(e)) throw e;
      if (!isPlainRead(args[0])) {
        console.warn(`[db] ${name}: a write failed on a dropped connection and was not tried again: ${sqlStart(args[0])}`);
        throw e;
      }
      console.warn(`[db] ${name}: a read failed on a dropped connection and was tried again`);
      return originalQuery(...args);
    });
  };

  (pool as unknown as { connect: (cb?: ConnectCallback) => Promise<pg.PoolClient> | void }).connect = (cb?: ConnectCallback) => {
    if (!cb) return checked();
    checked().then(
      (client) => cb(undefined, client, (release?: unknown) => client.release(release as boolean | Error | undefined)),
      (err: Error) => cb(err),
    );
  };
  return pool;
}

/** One SELECT (or WITH ... SELECT) that does not lock rows: safe to run again. */
function isPlainRead(query: unknown): boolean {
  const sql = typeof query === "string" ? query : ((query as { text?: string } | null)?.text ?? "");
  return /^\s*(SELECT|WITH)\b/i.test(sql) && !/\bFOR\s+(UPDATE|SHARE|NO KEY UPDATE|KEY SHARE)\b/i.test(sql) && !/\b(INSERT|UPDATE|DELETE)\b/i.test(sql.replace(/"[^"]*"/g, ""));
}

/** The first words of a query, for the log (Prisma sends values separately, so none are in it). */
function sqlStart(query: unknown): string {
  const sql = typeof query === "string" ? query : ((query as { text?: string } | null)?.text ?? "");
  return sql.replace(/\s+/g, " ").slice(0, 60);
}
