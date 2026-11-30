import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Lightweight timing for pages and actions.
 *
 *   return measure("page /animals", async () => { ...database work... });
 *
 * Logs one line per page or action with its total time, the number of database
 * round trips, and how many new database connections it had to open:
 *
 *   [perf] page /animals (navigation) 182ms · 3 queries (141ms in db) · 0 new connections
 *
 * PERF_LOG=0 turns it off. PERF_LOG=verbose also lists every query.
 */
type Query = { sql: string; ms: number };
type Store = { queries: Query[]; connections: number };

const storage = new AsyncLocalStorage<Store>();
const mode = process.env.PERF_LOG ?? "on";

export async function measure<T>(
  name: string,
  fn: () => Promise<T>,
  options: { page?: boolean } = {},
): Promise<T> {
  if (mode === "0") return fn();
  const store: Store = { queries: [], connections: 0 };
  const start = performance.now();
  let label = name;
  let skip = false;
  try {
    if (options.page) label = `${name} (${await pageRequestKind()})`;
    return await storage.run(store, fn);
  } catch (e) {
    // Redirects and "not found" are normal endings worth timing. Anything else with no
    // database work is Next.js stopping a prerender early, which is not a real request.
    const digest = String((e as { digest?: string })?.digest ?? "");
    skip =
      !digest.startsWith("NEXT_REDIRECT") && !digest.startsWith("NEXT_HTTP_ERROR") && store.queries.length === 0;
    throw e;
  } finally {
    if (!skip) log(label, performance.now() - start, store);
  }
}

function log(label: string, total: number, store: Store) {
  const dbMs = store.queries.reduce((sum, q) => sum + q.ms, 0);
  const detail =
    mode === "verbose"
      ? "\n" + store.queries.map((q) => `    ${q.ms.toFixed(0).padStart(5)}ms  ${q.sql}`).join("\n")
      : "";
  console.log(
    `[perf] ${label} ${total.toFixed(0)}ms · ${store.queries.length} queries (${dbMs.toFixed(0)}ms in db) · ` +
      `${store.connections} new connections${detail}`,
  );
}

/** A full page load, an in-app navigation, or a background prefetch of a link. */
async function pageRequestKind(): Promise<string> {
  const { headers } = await import("next/headers");
  const h = await headers();
  if (h.get("next-router-prefetch")) return "prefetch";
  if (h.get("rsc")) return "navigation";
  return "full load";
}

/** Called by the database layer for every round trip to Postgres. */
export function recordQuery(sql: string, ms: number) {
  storage.getStore()?.queries.push({ sql: shorten(sql), ms });
}

/** Called by the database layer when it has to open a new connection. */
export function recordConnection() {
  const store = storage.getStore();
  if (store) store.connections++;
}

function shorten(sql: string): string {
  const s = sql.replace(/\s+/g, " ").trim();
  const table = s.match(/(?:FROM|INTO|UPDATE)\s+"?(?:public"?\.)?"?(\w+)"?/i)?.[1];
  const verb = s.split(" ")[0].toUpperCase();
  return table ? `${verb} ${table}` : s.slice(0, 40);
}
