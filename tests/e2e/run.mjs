// Runs the end-to-end suites against a fresh local test database. Never touches Neon.
//
//   npm run test:e2e                     all suites
//   npm run test:e2e -- births landing   only these
//   npm run test:e2e -- --skip-build     reuse the last build in .next
//
// It starts PGlite (in memory) on 127.0.0.1:5544, applies prisma/migrations, builds the app with
// every database variable pointed at that database, then starts `next start` on 3918 once per
// sign-up mode (SMS with a fake Termii, invite code, closed) and runs the suites for that mode.
// Screenshots and server logs go to tests/e2e/.output/.
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, existsSync, mkdirSync, createWriteStream } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { startFakeTermii } from "./fake-termii.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const HERE = join(ROOT, "tests/e2e");
const OUT = join(HERE, ".output");
mkdirSync(OUT, { recursive: true });
const PORTS = { db: 5544, app: 3918, weekAhead: 3920, termii: 4999 };
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${PORTS.db}/postgres?sslmode=disable`;

// Which server modes each suite has checks for. Modes run in this order: SMS first, because the
// invite and closed checks replay requests captured in SMS mode.
const SUITES = {
  signup: ["sms", "invite", "closed"],
  settings: ["sms", "invite"],
  "animals-list": ["invite"],
  "add-animal": ["invite"],
  answers: ["invite"],
  births: ["invite"],
  install: ["invite"],
  landing: ["invite"],
};
const MODES = {
  sms: { TERMII_API_KEY: "fake-key", TERMII_BASE_URL: `http://127.0.0.1:${PORTS.termii}`, TERMII_SENDER_ID: "Bredda", INVITE_CODE: "FARM2027" },
  invite: { INVITE_CODE: "FARM2027", SUPPORT_WHATSAPP: "0809 123 4567" },
  closed: {},
};

const args = process.argv.slice(2);
const skipBuild = args.includes("--skip-build");
const wanted = args.filter((a) => !a.startsWith("--"));
for (const w of wanted) if (!SUITES[w]) fail(`Unknown suite "${w}". Suites: ${Object.keys(SUITES).join(", ")}`);
const chosen = wanted.length ? wanted : Object.keys(SUITES);

function fail(msg) {
  console.error(msg);
  process.exit(2);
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
  for (const name of names) env[name] = DB_URL;
  for (const name of ["TERMII_API_KEY", "TERMII_BASE_URL", "TERMII_SENDER_ID", "INVITE_CODE", "SUPPORT_WHATSAPP", "CODE_SMS_DAILY_LIMIT"]) delete env[name];
  return { ...env, ...(mode ? MODES[mode] : {}), ...extra };
}
function assertLocal(env) {
  for (const [k, v] of Object.entries(env)) {
    if (/database/i.test(k) && v !== DB_URL) fail(`Refusing to start: ${k} is not the local test database.`);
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
  if (!(await portFree(port))) fail(`Port ${port} (${what}) is in use. Stop whatever is using it and try again.`);
}

// ---- 2. Fresh database ----
console.log(`Test database: PGlite in memory on 127.0.0.1:${PORTS.db}`);
start(join(ROOT, "node_modules/.bin/pglite-server"), ["--port", String(PORTS.db), "--max-connections", "20"], { log: join(OUT, "pglite.log") });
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
for (const mode of ["sms", "invite", "closed"]) {
  const suites = chosen.filter((s) => SUITES[s].includes(mode));
  if (!suites.length) continue;
  console.log(`\n==== Server in ${mode} mode ====`);
  const termii = mode === "sms" ? await startFakeTermii(PORTS.termii) : null;
  const log = join(OUT, `server-${mode}.log`);
  const env = appEnv(mode);
  assertLocal(env);
  const app = start(next, ["start", "-p", String(PORTS.app)], { env, log });
  let weekAhead = null;
  if (mode === "invite" && suites.includes("landing")) {
    const env2 = appEnv(mode, { NODE_OPTIONS: `--require ${join(HERE, "fake-week-later.cjs")}` });
    weekAhead = start(next, ["start", "-p", String(PORTS.weekAhead)], { env: env2, log: join(OUT, "server-week-ahead.log") });
    await waitFor(`http://localhost:${PORTS.weekAhead}/`);
  }
  await waitFor(`http://localhost:${PORTS.app}/`);
  for (const s of suites) {
    console.log(`\n---- ${s} (${mode}) ----`);
    const code = await run(process.execPath, [join(HERE, `${s}.mjs`)], {
      env: { ...process.env, E2E_MODE: mode, E2E_DATABASE_URL: DB_URL, E2E_SERVER_LOG: log },
    });
    results.push({ suite: s, mode, ok: code === 0 });
  }
  await stop(app);
  await stop(weekAhead);
  if (termii) await new Promise((r) => termii.close(r));
}

// ---- 5. Summary ----
console.log("\n==== Summary ====");
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.suite} (${r.mode})`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} of ${results.length} suite runs failed. Screenshots and logs: tests/e2e/.output/` : `\nAll ${results.length} suite runs passed.`);
process.exit(failed ? 1 : 0);
