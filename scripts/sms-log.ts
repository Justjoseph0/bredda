// Shows the latest SMS the app sent or tried to send.
//   npm run sms:log            (last 30)
//   npm run sms:log -- 100     (last 100)
//   npm run sms:log -- failed  (only failures)
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const arg = process.argv[2];
  const onlyFailed = arg === "failed";
  const take = arg && /^\d+$/.test(arg) ? Number(arg) : 30;
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const logs = await prisma.smsLog.findMany({
      where: onlyFailed ? { status: "FAILED" } : {},
      orderBy: { createdAt: "desc" },
      take,
    });
    console.table(
      logs.map((l) => ({
        when: l.createdAt.toISOString().replace("T", " ").slice(0, 16),
        phone: l.phone,
        purpose: l.purpose,
        status: l.status,
        via: l.provider,
        message: l.message.length > 60 ? `${l.message.slice(0, 57)}...` : l.message,
        error: l.error ?? "",
      })),
    );
    for (const l of logs.filter((x) => x.status === "FAILED")) {
      console.log(`\n${l.createdAt.toISOString()} ${l.phone}: ${l.error}\n  Termii said: ${JSON.stringify(l.response)}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
