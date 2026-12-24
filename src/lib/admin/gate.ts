// The first check on every /admin page, run by proxy.ts before anything renders, so everyone who
// is not signed-in staff (or may not open that page) gets a real 404. The pages and actions check
// again with getStaff() / requireStaff(). Plain pg and node:crypto: proxy.ts cannot load the
// app's server-only database module.
import { createHash } from "node:crypto";
import pg from "pg";
import { mayOpen, ownerEmails, type StaffRoleValue } from "./rules";

const globalForGate = globalThis as unknown as { adminGatePool?: pg.Pool };
function pool(): pg.Pool {
  globalForGate.adminGatePool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2, idleTimeoutMillis: 10_000 });
  return globalForGate.adminGatePool;
}

/** True when this admin cookie belongs to staff who may open this path now. */
export async function adminMayOpen(token: string | undefined, pathname: string): Promise<boolean> {
  if (!token || token.length > 100) return false;
  try {
    const { rows } = await pool().query<{ email: string; role: StaffRoleValue }>(
      `SELECT st.email, st.role FROM "AdminSession" s JOIN "Staff" st ON st.id = s."staffId"
       WHERE s."tokenHash" = $1 AND s."expiresAt" > (now() AT TIME ZONE 'UTC') AND st."removedAt" IS NULL`,
      [createHash("sha256").update(token).digest("hex")],
    );
    if (rows.length !== 1) return false;
    const role: StaffRoleValue = ownerEmails().includes(rows[0].email) ? "OWNER" : rows[0].role;
    return mayOpen(role, pathname);
  } catch (e) {
    console.error("[admin] gate check failed:", (e as Error).message);
    return false;
  }
}
