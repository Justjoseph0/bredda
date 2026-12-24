// Runs a database command against the LIVE database, after you type "live".
//   npm run db:deploy:live
//   npm run pin:reset:live -- 0803 123 4567
//   npm run account:delete:live -- 0803 123 4567   (or a Google email)
//   npm run reminder:check:live -- 0803 123 4567 you@gmail.com   (read-only)
//   npm run push:me:live -- 0803 123 4567       (your own morning reminder; needs LIVE_VAPID_* in .env)
//   npm run push:text:live -- 0803 123 4567 Check on JJ   (one message to your own iPhone; LIVE_VAPID_*)
// Uses LIVE_DATABASE_URL and LIVE_DATABASE_URL_UNPOOLED from .env. The command
// itself runs with those as DATABASE_URL and DATABASE_URL_UNPOOLED.
import "dotenv/config";
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { databaseKey, hostOf, liveUrls } from "./db-target";

// Live's phone reminder keys, copied from Vercel into .env. The dev ones are never used here.
const liveVapid = () => ({
  VAPID_PUBLIC_KEY: process.env.LIVE_VAPID_PUBLIC_KEY ?? "",
  VAPID_PRIVATE_KEY: process.env.LIVE_VAPID_PRIVATE_KEY ?? "",
  VAPID_SUBJECT: process.env.LIVE_VAPID_SUBJECT ?? "",
});

const COMMANDS: Record<string, { what: string; run: (args: string[]) => string[]; env?: () => Record<string, string> }> = {
  "db:deploy": { what: "apply database migrations", run: () => ["npx", "prisma", "migrate", "deploy"] },
  "pin:reset": { what: "reset a farmer's PIN", run: (args) => ["npx", "tsx", "scripts/reset-pin.ts", ...args] },
  "account:delete": { what: "delete a farmer's account", run: (args) => ["npx", "tsx", "scripts/delete-account.ts", ...args] },
  "reminder:check": { what: "READ (change nothing) one farmer's reminder details", run: (args) => ["npx", "tsx", "scripts/reminder-check.ts", ...args] },
  "push:me": {
    what: "send YOUR OWN morning phone reminder (one account only, asks again before sending)",
    run: (args) => ["npx", "tsx", "scripts/push-me.ts", ...args],
    env: liveVapid,
  },
  "push:text": {
    what: "send ONE message you wrote to YOUR OWN iPhone (asks again before sending)",
    run: (args) => ["npx", "tsx", "scripts/push-text.ts", ...args],
    env: liveVapid,
  },
};

function stop(message: string): never {
  console.error(`\n${message}\nNothing was done.`);
  process.exit(1);
}

async function main() {
  const [name, ...args] = process.argv.slice(2);
  const command = COMMANDS[name];
  if (!command) stop(`Unknown command "${name}". Use one of: ${Object.keys(COMMANDS).join(", ")}.`);

  const { pooled, direct } = liveUrls();
  if (!pooled || !direct) {
    const lower = Object.keys(process.env).filter((k) => k !== k.toUpperCase() && k.toUpperCase().startsWith("LIVE_DATABASE"));
    stop(
      "LIVE_DATABASE_URL and LIVE_DATABASE_URL_UNPOOLED must both be set in .env." +
        (lower.length ? `\nFound ${lower.join(", ")}: names are case-sensitive, write it in capitals.` : ""),
    );
  }
  if (!databaseKey(pooled) || !databaseKey(direct)) stop("A LIVE_DATABASE_URL value is not a valid URL.");
  if (hostOf(direct).includes("-pooler")) {
    stop("LIVE_DATABASE_URL_UNPOOLED points at the -pooler host. Use the direct host (without -pooler).");
  }
  if (databaseKey(pooled) !== databaseKey(direct)) {
    stop("LIVE_DATABASE_URL and LIVE_DATABASE_URL_UNPOOLED point at different databases.");
  }
  const dev = [process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED].map(databaseKey);
  if (dev.includes(databaseKey(direct))) {
    stop("The live database is the same as DATABASE_URL (dev). Check .env.");
  }

  const line = "=".repeat(60);
  console.log(`\n${line}\n  LIVE DATABASE: ${hostOf(direct)}\n  About to ${command.what} on the LIVE database.\n${line}`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question('Type "live" to continue: ')).trim();
  rl.close();
  if (answer !== "live") stop("You did not type live.");

  const [bin, ...rest] = command.run(args);
  const result = spawnSync(bin, rest, {
    stdio: "inherit",
    env: { ...process.env, ...command.env?.(), DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: direct, BREDDA_DB_TARGET: "live" },
  });
  process.exit(result.status ?? 1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
