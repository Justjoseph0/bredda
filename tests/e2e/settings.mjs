// Settings: the SMS reminders switch is hidden without Termii and shown with it, the farmer's saved
// choice is never changed by that, and Log out is here (not on the animals list).
import { chromium } from "playwright";
import { BASE, MODE, OUT, connectDb, e164, newContext, phone, signUp, suite } from "./lib.mjs";

const { check, done } = suite();
const db = await connectDb();
const b = await chromium.launch();
const p = await (await newContext(b, {}, { ip: MODE === "sms" ? "10.23.0.1" : "10.23.0.2" })).newPage();
p.setDefaultTimeout(15000);

const three = MODE === "sms" ? "931" : "932";
await signUp(p, phone(three), "5791");
// Without Termii, a farmer who had turned SMS off keeps that choice (and the other way round).
const saved = MODE === "sms";
await db.query(`UPDATE "User" SET "reminderSmsEnabled"=$2 WHERE phone=$1`, [e164(three), saved]);

await p.goto(`${BASE}/settings`);
await p.waitForLoadState("networkidle");
const main = p.getByRole("main");
const text = await main.innerText();
const switches = (await p.getByRole("switch", { name: "SMS reminders" }).count()) + (await p.getByText("SMS reminders").count());
if (MODE === "sms") {
  check(switches > 0, "Termii set: SMS reminders switch shown");
} else {
  check(switches === 0, "no Termii: SMS reminders switch hidden");
  check(!/text|SMS/i.test(text), "no Termii: no mention of texts or SMS in Settings", text.replace(/\n+/g, " | "));
}
check((await main.getByRole("button", { name: "Log out" }).count()) === 1, "Log out is in Settings");
const after = (await db.query(`SELECT "reminderSmsEnabled" v FROM "User" WHERE phone=$1`, [e164(three)])).rows[0].v;
check(after === saved, "saved choice unchanged", `${saved} → ${after}`);
await p.screenshot({ path: `${OUT}/settings-${MODE}.png` });

await main.getByRole("button", { name: "Log out" }).click();
await p.waitForURL((u) => !u.pathname.startsWith("/settings"));
await p.goto(`${BASE}/today`);
await p.waitForLoadState("networkidle");
check(!p.url().endsWith("/today"), "after Log out, Today needs a log in again", p.url());

await b.close();
await db.end();
done();
