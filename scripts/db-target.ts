// Tells the dev database (DATABASE_URL) and the live one (LIVE_DATABASE_URL) apart.
// Relative imports only; used by scripts, never by the app.

/** The Neon endpoint and database a URL points at, the same for its pooled and direct forms. */
export function databaseKey(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return `${u.hostname.replace("-pooler.", ".").toLowerCase()}:${u.port || "5432"}${u.pathname}`;
  } catch {
    return null;
  }
}

/** Host only, never the password: safe to print. */
export function hostOf(url: string | undefined): string {
  try {
    return new URL(url ?? "").host || "(not set)";
  } catch {
    return "(not a URL)";
  }
}

export function liveUrls(): { pooled: string | undefined; direct: string | undefined } {
  return { pooled: process.env.LIVE_DATABASE_URL, direct: process.env.LIVE_DATABASE_URL_UNPOOLED };
}

/** True if this URL is the live database (pooled or direct). */
export function isLive(url: string | undefined): boolean {
  const key = databaseKey(url);
  if (!key) return false;
  const { pooled, direct } = liveUrls();
  return key === databaseKey(pooled) || key === databaseKey(direct);
}
