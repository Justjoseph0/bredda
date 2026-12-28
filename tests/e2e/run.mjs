// Runs the end-to-end suites against a fresh local test database. Never touches Neon.
//
//   npm run test:e2e                     all suites
//   npm run test:e2e -- births landing   only these
//   npm run test:e2e -- --skip-build     reuse the last build in .next
//
// It starts PGlite (in memory) on 127.0.0.1:5544, applies prisma/migrations, builds the app with
// every database variable pointed at that database, then starts `next start` on 3918 once per
// sign-up mode and runs the suites for that mode: sms (codes from a fake VerifyNow, reminder SMS
// through a fake Termii), termii (Termii but no VerifyNow: still invite codes), invite, closed.
// Phone reminders go to a fake push service on 127.0.0.1:4998, with fresh keys each run.
// Screenshots and server logs go to tests/e2e/.output/.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync, mkdirSync, createWriteStream } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import webpush from "web-push";
import { startFakePush } from "./fake-push.mjs";
import { startFakeTermii } from "./fake-termii.mjs";
import { FAKE_VERIFYNOW, startFakeVerifyNow } from "./fake-verifynow.mjs";
import { FAKE_GOOGLE, startFakeGoogle } from "./fake-google.mjs";
import { startDbRelay } from "./db-relay.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const HERE = join(ROOT, "tests/e2e");
const OUT = join(HERE, ".output");
mkdirSync(OUT, { recursive: true });
const PORTS = { db: 5544, dbRelay: 5546, dbControl: 4995, app: 3918, weekAhead: 3920, sunday: 3921, monday: 3922, termii: 4999, push: 4998, verifynow: 4997, google: 4996 };
// E2E_POSTGRES_PORT: use a real Postgres already running on this computer (user and password
// "postgres") instead of PGlite, in a new database made for this run. PGlite cannot take many
// connections at once, so the tests of requests arriving together need real Postgres.
const REAL_PG_PORT = process.env.E2E_POSTGRES_PORT ? Number(process.env.E2E_POSTGRES_PORT) : null;
const REAL_PG_DB = `bredda_e2e_${Date.now().toString(36)}`;
const DB_URL = REAL_PG_PORT
  ? `postgresql://postgres:postgres@127.0.0.1:${REAL_PG_PORT}/${REAL_PG_DB}?sslmode=disable`
  : `postgresql://postgres:postgres@127.0.0.1:${PORTS.db}/postgres?sslmode=disable`;

// The app reaches the database through a relay a suite can cut or freeze (db-relay.mjs), to test
// what happens when the network drops. The suites' own database access goes straight to it.
const APP_DB_URL = DB_URL.replace(/:\d+\//, `:${PORTS.dbRelay}/`);

// Which server modes each suite has checks for. Modes run in this order: SMS first, because the
// invite and closed checks replay requests captured in SMS mode.
const SUITES = {
  signup: ["sms", "termii", "invite", "closed"],
  codes: ["sms"],
  google: ["sms", "termii", "invite", "closed"],
  "delete-account": ["sms"],
  // Screenshots only (tests/e2e/.output/shot-*.png): run it by name, it is not in the full run.
  shots: ["sms"],
  "animal-shots": ["invite"],
  "admin-overview-shots": ["invite"],
  settings: ["sms", "invite"],
  "animals-list": ["invite"],
  "animal-page": ["invite"],
  "add-animal": ["invite"],
  answers: ["invite"],
  births: ["invite"],
  install: ["invite"],
  landing: ["sms", "invite", "closed"],
  push: ["invite"],
  nav: ["invite"],
  "cron-sms": ["sms", "invite"],
  admin: ["invite"],
  "admin-overview": ["invite"],
  "admin-farmers": ["sms"],
  "birth-alarm": ["invite"],
  "admin-pages": ["invite"],
  "admin-messages": ["invite"],
  "db-network": ["invite"],
  "cron-runs": ["invite"],
};
const TERMII_ENV = { TERMII_API_KEY: "fake-key", TERMII_BASE_URL: `http://127.0.0.1:${PORTS.termii}`, TERMII_SENDER_ID: "Bredda" };
// "Continue with Google" through the fake Google, in every mode but termii (which checks that
// the button is hidden without the keys).
const GOOGLE_ENV = { GOOGLE_CLIENT_ID: FAKE_GOOGLE.clientId, GOOGLE_CLIENT_SECRET: FAKE_GOOGLE.secret, GOOGLE_TEST_ORIGIN: `http://127.0.0.1:${PORTS.google}` };
const MODES = {
  sms: {
    ...GOOGLE_ENV,
    ...TERMII_ENV,
    VERIFYNOW_CUSTOMER_ID: FAKE_VERIFYNOW.customerId,
    VERIFYNOW_KEY: FAKE_VERIFYNOW.key,
    VERIFYNOW_BASE_URL: `http://127.0.0.1:${PORTS.verifynow}`,
    INVITE_CODE: "FARM2027",
    SUPPORT_WHATSAPP: "0809 123 4567",
  },
  termii: { ...TERMII_ENV, INVITE_CODE: "FARM2027", SUPPORT_WHATSAPP: "0809 123 4567" },
  invite: { ...GOOGLE_ENV, INVITE_CODE: "FARM2027", SUPPORT_WHATSAPP: "0809 123 4567" },
  closed: { ...GOOGLE_ENV },
};

const args = process.argv.slice(2);
const skipBuild = args.includes("--skip-build");
const wanted = args.filter((a) => !a.startsWith("--"));
for (const w of wanted) if (!SUITES[w]) fail(`Unknown suite "${w}". Suites: ${Object.keys(SUITES).join(", ")}`);
const chosen = wanted.length ? wanted : Object.keys(SUITES).filter((s) => !s.endsWith("shots"));

function fail(msg) {
  console.error(msg);
  process.exit(2);
}

// Phone reminders: fresh test keys each run, sent to the fake push service on this computer. It
// speaks HTTPS with a certificate made now, trusted only by the processes this runner starts.
const vapid = webpush.generateVAPIDKeys();
const TLS_DIR = join(OUT, "tls");
mkdirSync(TLS_DIR, { recursive: true });
const tlsMade = spawnSync("openssl", [
  "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=127.0.0.1",
  "-addext", "subjectAltName=IP:127.0.0.1",
  "-keyout", join(TLS_DIR, "key.pem"), "-out", join(TLS_DIR, "cert.pem"),
], { stdio: "ignore" }).status;
if (tlsMade !== 0) fail("Could not make a test certificate with openssl.");
const TLS = { key: readFileSync(join(TLS_DIR, "key.pem")), cert: readFileSync(join(TLS_DIR, "cert.pem")) };
const SHARED = {
  VAPID_PUBLIC_KEY: vapid.publicKey,
  VAPID_PRIVATE_KEY: vapid.privateKey,
  VAPID_SUBJECT: "https://bredda.test",
  PUSH_TEST_ORIGIN: `https://127.0.0.1:${PORTS.push}`,
  NODE_EXTRA_CA_CERTS: join(TLS_DIR, "cert.pem"),
  CRON_SECRET: "e2e-cron-secret",
  // Check a pooled connection before reuse after 1.5 s idle instead of 30 s, so the suite that
  // freezes the network does not have to wait (src/lib/db-pool.ts).
  DB_CHECK_AFTER_IDLE_MS: "1500",
  DB_QUERY_TIMEOUT_MS: "5000",
  // The admin's owner in the tests (signs in through the fake Google). Never a real address.
  ADMIN_OWNER_EMAILS: "owner@bredda.test",
  // Left out of the admin numbers: one fake phone and one fake Google email.
  ADMIN_TEST_ACCOUNTS: "0807 000 0099, Tester@bredda.test",
};

/** Days from today (in Nigeria) to the next given weekday (0 Sunday … 6 Saturday), 1 to 7. */
function daysTo(weekday) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
  const now = new Date(`${today}T12:00:00Z`).getUTCDay();
  return ((weekday - now + 7) % 7) || 7;
}

// ---- The app's environment: every database variable goes to the local test database ----
// Next.js also reads .env, but a variable already set here wins, so .env cannot point the app
// anywhere else. Any .env variable with DATABASE in its name is overridden, whatever its case.
function appEnv(mode, extra = {}) {
  const env = { ...process.env, NODE_ENV: "production", TZ: "UTC", NEXT_TELEMETRY_DISABLED: "1" };
  const names = new Set(["DATABASE_URL", "DATABASE_URL_UNPOOLED", "LIVE_DATABASE_URL", "LIVE_DATABASE_URL_UNPOOLED"]);
  if (existsSync(join(ROOT, ".env"))) {
    for (const line of readFileSync(join(ROOT, ".env"), "utf8").split("\n")) {
      const name = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1];
      if (name && /database/i.test(name)) names.add(name);
    }
  }
  for (const name of Object.keys(env)) if (/database/i.test(name)) names.add(name);
  for (const name of names) env[name] = APP_DB_URL;
  for (const name of ["TERMII_API_KEY", "TERMII_BASE_URL", "TERMII_SENDER_ID", "INVITE_CODE", "SUPPORT_WHATSAPP", "CODE_SMS_DAILY_LIMIT", "CODE_SMS_IP_DAILY_LIMIT", "CRON_SECRET", "PUSH_TEST_ORIGIN", "ADMIN_OWNER_EMAILS", "ADMIN_TEST_ACCOUNTS"]) delete env[name];
  for (const name of Object.keys(env)) if (name.startsWith("VERIFYNOW_")) delete env[name];
  for (const name of Object.keys(env)) if (name.startsWith("VAPID_")) delete env[name];
  // Set to empty, not deleted: Next.js would read a deleted one back from .env (where the Google
  // keys for the admin sign-in are), and the modes without Google keys would get them.
  for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_TEST_ORIGIN"]) env[name] = "";
  for (const name of Object.keys(env)) if (name.startsWith("GOOGLE_") && env[name] !== "") delete env[name];
  return { ...env, ...SHARED, ...(mode ? MODES[mode] : {}), ...extra };
}
function assertLocal(env) {
  for (const [k, v] of Object.entries(env)) {
    if (/database/i.test(k) && v !== APP_DB_URL) fail(`Refusing to start: ${k} is not the local test database.`);
  }
}

// ---- Child processes ----
const children = new Set();
function start(cmd, argv, { env, log, cwd = ROOT } = {}) {
  const child = spawn(cmd, argv, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  children.add(child);
  child.on("exit", () => children.delete(child));
  if (log) {
    const out = createWriteStream(log);
    child.stdout.pipe(out);
    child.stderr.pipe(out);
  } else {
    child.stdout.resume();
    child.stderr.resume();
  }
  return child;
}
function stop(child) {
  if (!child || child.exitCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    child.once("exit", resolve);
    child.kill("SIGTERM");
    setTimeout(() => child.kill("SIGKILL"), 5000).unref();
  });
}
function cleanup() {
  for (const c of children) c.kill("SIGKILL");
}
process.on("exit", cleanup);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit(130));

function run(cmd, argv, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, argv, { cwd: ROOT, stdio: "inherit", ...opts });
    children.add(child);
    child.on("exit", (code) => {
      children.delete(child);
      resolve(code ?? 1);
    });
  });
}
function portFree(port) {
  return new Promise((resolve) => {
    const s = createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
}
async function waitFor(url, ms = 60000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  fail(`Timed out waiting for ${url}`);
}

// ---- 1. Ports ----
for (const [what, port] of Object.entries(PORTS)) {
  if (what === "db" && REAL_PG_PORT) continue;
  if (!(await portFree(port))) fail(`Port ${port} (${what}) is in use. Stop whatever is using it and try again.`);
}

// ---- 2. Fresh database ----
if (REAL_PG_PORT) {
  console.log(`Test database: real Postgres on 127.0.0.1:${REAL_PG_PORT}, new database ${REAL_PG_DB}`);
  const admin = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${REAL_PG_PORT}/postgres?sslmode=disable` });
  await admin.connect().catch((e) => fail(`No Postgres on 127.0.0.1:${REAL_PG_PORT}: ${e.message}`));
  await admin.query(`CREATE DATABASE ${REAL_PG_DB}`);
  // Neon runs in UTC, and the tests' now() must mean the same as the app's dates.
  await admin.query(`ALTER DATABASE ${REAL_PG_DB} SET timezone TO 'UTC'`);
  await admin.end();
} else {
  console.log(`Test database: PGlite in memory on 127.0.0.1:${PORTS.db}`);
  start(join(ROOT, "node_modules/.bin/pglite-server"), ["--port", String(PORTS.db), "--max-connections", "20"], { log: join(OUT, "pglite.log") });
}
let db;
for (let i = 0; ; i++) {
  try {
    db = new pg.Client({ connectionString: DB_URL });
    await db.connect();
    break;
  } catch (e) {
    await db.end().catch(() => {});
    if (i > 50) fail(`PGlite did not start: ${e.message}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
const migrations = readdirSync(join(ROOT, "prisma/migrations"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
for (const m of migrations) await db.query(readFileSync(join(ROOT, "prisma/migrations", m, "migration.sql"), "utf8"));
await db.end();
console.log(`Applied ${migrations.length} migrations.`);

await startDbRelay(PORTS.dbRelay, PORTS.dbControl, { host: "127.0.0.1", port: REAL_PG_PORT ?? PORTS.db });

// ---- 3. Build ----
const next = join(ROOT, "node_modules/.bin/next");
if (!skipBuild) {
  console.log("Building the app...");
  const env = appEnv(null);
  assertLocal(env);
  if ((await run(next, ["build"], { env })) !== 0) fail("Build failed.");
} else if (!existsSync(join(ROOT, ".next/BUILD_ID"))) fail("No build in .next: run without --skip-build.");

// ---- 4. Suites, mode by mode ----
const results = [];
const push = await startFakePush(PORTS.push, TLS);
for (const mode of ["sms", "termii", "invite", "closed"]) {
  const suites = chosen.filter((s) => SUITES[s].includes(mode));
  if (!suites.length) continue;
  console.log(`\n==== Server in ${mode} mode ====`);
  const termii = mode === "sms" || mode === "termii" ? await startFakeTermii(PORTS.termii) : null;
  const verifynow = mode === "sms" ? await startFakeVerifyNow(PORTS.verifynow) : null;
  const google = await startFakeGoogle(PORTS.google);
  const log = join(OUT, `server-${mode}.log`);
  const env = appEnv(mode);
  assertLocal(env);
  const app = start(next, ["start", "-p", String(PORTS.app)], { env, log });
  // The same app with its clock moved on: a week ahead (landing page), and on the next Monday
  // and Sunday (the daily reminder jobs).
  const shifted = [];
  const startShifted = async (name, port, days) => {
    const env2 = appEnv(mode, { NODE_OPTIONS: `--require ${join(HERE, "fake-clock.cjs")}`, FAKE_CLOCK_DAYS: String(days) });
    assertLocal(env2);
    shifted.push(start(next, ["start", "-p", String(port)], { env: env2, log: join(OUT, `server-${name}.log`) }));
    await waitFor(`http://localhost:${port}/`);
  };
  if (mode === "invite" && suites.includes("landing")) await startShifted("week-ahead", PORTS.weekAhead, 7);
  if (mode === "invite" && suites.includes("push")) {
    await startShifted("monday", PORTS.monday, daysTo(1));
    await startShifted("sunday", PORTS.sunday, daysTo(0));
  }
  await waitFor(`http://localhost:${PORTS.app}/`);
  for (const s of suites) {
    console.log(`\n---- ${s} (${mode}) ----`);
    const code = await run(process.execPath, [join(HERE, `${s}.mjs`)], {
      env: {
        ...process.env,
        E2E_MODE: mode,
        E2E_DATABASE_URL: DB_URL,
        E2E_DB_CONTROL: `http://127.0.0.1:${PORTS.dbControl}`,
        E2E_SERVER_LOG: log,
        E2E_CRON_SECRET: SHARED.CRON_SECRET,
        // For scripts/push-me.ts, run by the push suite against the fake push service.
        E2E_VAPID_PUBLIC_KEY: SHARED.VAPID_PUBLIC_KEY,
        E2E_VAPID_PRIVATE_KEY: SHARED.VAPID_PRIVATE_KEY,
        E2E_PUSH_TEST_ORIGIN: SHARED.PUSH_TEST_ORIGIN,
        NODE_EXTRA_CA_CERTS: SHARED.NODE_EXTRA_CA_CERTS,
        E2E_MONDAY_DAYS: String(daysTo(1)),
        E2E_SUNDAY_DAYS: String(daysTo(0)),
      },
    });
    results.push({ suite: s, mode, ok: code === 0 });
  }
  await stop(app);
  for (const s of shifted) await stop(s);
  if (termii) await new Promise((r) => termii.close(r));
  if (verifynow) await new Promise((r) => verifynow.close(r));
  await new Promise((r) => google.close(r));
}

await new Promise((r) => push.close(r));

// ---- 5. Summary ----
console.log("\n==== Summary ====");
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.suite} (${r.mode})`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} of ${results.length} suite runs failed. Screenshots and logs: tests/e2e/.output/` : `\nAll ${results.length} suite runs passed.`);
process.exit(failed ? 1 : 0);
