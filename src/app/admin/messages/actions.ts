"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { TYPE_LABELS, todayInNigeria } from "@/lib/animals";
import { farmerLabel, searchWhere } from "@/lib/admin/farmers";
import { audit, reauthHref, requireStaff } from "@/lib/admin/staff";
import {
  MESSAGE_PAGES,
  TEXT_MAX,
  TITLE_MAX,
  audienceWhere,
  countAudience,
  groupLabel,
  isQuietTime,
  ownAccountIds,
  readAudience,
  sendMessage,
  slotDate,
  type AudienceInput,
} from "@/lib/farmer-messages";

// Messages to farmers. Every action checks the staff login on the server and goes in History.
// Rules: a message really goes out only after SEND is typed; nothing goes out now between 9pm and
// 7am Lagos time; "Everyone" needs the owner, a Google sign-in from the last few minutes, and at
// most one a day. "Send to me first" goes only to staff's own accounts (ADMIN_TEST_ACCOUNTS).

export type Counts = { farmers: number; farmersWithPhone: number; phones: number };
export type SendResult = { ok: true; status: "sent" | "scheduled"; farmers: number; phonesSent: number } | { ok: false; error: string; reauth?: string };

const PATH = "/admin/messages";

/** The message itself, checked: a title and text within their limits, and a known page. */
function readMessage(raw: unknown): { title: string; body: string; url: string } | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const title = typeof r.title === "string" ? r.title.replace(/\s+/g, " ").trim() : "";
  const body = typeof r.body === "string" ? r.body.replace(/[ \t]+/g, " ").trim() : "";
  const url = typeof r.url === "string" ? r.url : "";
  if (!title || title.length > TITLE_MAX || !body || body.length > TEXT_MAX) return null;
  if (!MESSAGE_PAGES.some((p) => p.url === url)) return null;
  return { title, body, url };
}

async function labelFor(a: AudienceInput): Promise<string | null> {
  if (a.to === "everyone") return "Everyone";
  if (a.to === "group") return groupLabel(a, (t) => TYPE_LABELS[t].many);
  const u = await prisma.user.findUnique({ where: { id: a.userId }, select: { name: true, phone: true, googleEmail: true } });
  return u ? farmerLabel(u) : null;
}

/** How many farmers the message is for, and how many phones it reaches (for the form). */
export async function countFor(raw: unknown): Promise<Counts | null> {
  await requireStaff({ path: PATH });
  const a = readAudience(raw);
  if (!a) return null;
  return countAudience(prisma, audienceWhere(a, todayInNigeria()));
}

/** "One farmer": up to 8 matches by name, phone or email, phones masked. */
export async function findFarmers(q: string): Promise<{ id: string; label: string }[]> {
  await requireStaff({ path: PATH });
  const where = typeof q === "string" ? searchWhere(q.trim().slice(0, 100)) : null;
  if (!where) return [];
  const rows = await prisma.user.findMany({ where: { AND: [where, { blockedAt: null }] }, take: 8, orderBy: { createdAt: "desc" }, select: { id: true, name: true, phone: true, googleEmail: true } });
  return rows.map((u) => ({ id: u.id, label: farmerLabel(u) }));
}

/** "Send to me first": now, to staff's own farmer accounts only, at any hour. */
export async function sendTest(raw: unknown): Promise<SendResult> {
  const staff = await requireStaff({ path: PATH });
  const msg = readMessage(raw);
  if (!msg) return { ok: false, error: "Write a title and a text first." };
  const userIds = await ownAccountIds(prisma);
  if (!userIds.length) return { ok: false, error: "Your own Bredda account is not set up for tests (ADMIN_TEST_ACCOUNTS)." };
  const today = todayInNigeria();
  const m = await prisma.adminMessage.create({
    data: { ...msg, audience: "TEST", toLabel: "Only you (test)", filters: { userIds }, timing: "NOW", sendDate: new Date(`${today}T00:00:00Z`), createdByEmail: staff.email },
    select: { id: true },
  });
  const sent = await sendMessage(prisma, m.id, today);
  await audit(staff, "message_test", { details: `“${msg.title}” to your own account (${sent?.phonesSent ?? 0} ${sent?.phonesSent === 1 ? "phone" : "phones"})` });
  revalidatePath(PATH);
  return { ok: true, status: "sent", farmers: sent?.farmers ?? 0, phonesSent: sent?.phonesSent ?? 0 };
}

/** The real thing, after SEND is typed: now, or with the next 7am or 6pm reminders. */
export async function sendToFarmers(raw: unknown): Promise<SendResult> {
  const staff = await requireStaff({ path: PATH });
  const r = (raw ?? {}) as Record<string, unknown>;
  const msg = readMessage(r);
  const a = readAudience(r.audience);
  const timing = r.timing === "MORNING" || r.timing === "EVENING" ? r.timing : r.timing === "NOW" ? "NOW" : null;
  if (!msg || !a || !timing) return { ok: false, error: "Something is missing. Check who gets it, the message and when." };
  if (r.typed !== "SEND") return { ok: false, error: "Type SEND to send it." };
  if (timing === "NOW" && isQuietTime()) {
    return { ok: false, error: "Nothing goes out between 9pm and 7am Lagos time. Choose “With the 7am reminders”." };
  }
  if (a.to === "group" && !a.type && !a.state && !a.notActive) return { ok: false, error: "Choose at least one filter for a group, or choose Everyone." };
  const today = todayInNigeria();
  const sendDay = timing === "NOW" ? today : slotDate(timing, today);
  const counts = await countAudience(prisma, audienceWhere(a, today));
  if (counts.farmers === 0) return { ok: false, error: "Nobody is in this group. Change who gets it." };
  // A group that reaches every farmer is a message to everyone: the same rules.
  const reachesEveryone =
    a.to === "everyone" || (a.to === "group" && counts.farmers >= (await prisma.user.count({ where: audienceWhere({ to: "everyone" }, today) })));

  if (reachesEveryone) {
    if (staff.role !== "OWNER") {
      await audit(staff, "refused_message_everyone");
      return { ok: false, error: a.to === "group" ? "This group is every farmer: only the owner can message everyone." : "Only the owner can message everyone." };
    }
    if (!staff.freshSignIn) {
      return { ok: false, error: a.to === "group" ? "This group is every farmer. Sign in with Google again to message everyone." : "Sign in with Google again to message everyone.", reauth: reauthHref(PATH) };
    }
    const already = await prisma.adminMessage.count({
      where: {
        status: { not: "CANCELLED" },
        sendDate: new Date(`${sendDay}T00:00:00Z`),
        OR: [{ audience: "EVERYONE" }, { filters: { path: ["reachesEveryone"], equals: true } }],
      },
    });
    if (already) return { ok: false, error: `${a.to === "group" ? "This group is every farmer, and there" : "There"} is already a message to everyone on that day. One a day at most.` };
  }

  const toLabel = await labelFor(a);
  if (!toLabel) return { ok: false, error: "That farmer is no longer in Bredda." };

  const filters =
    a.to === "one" ? { userId: a.userId } : a.to === "group" ? { type: a.type, state: a.state, notActive: a.notActive, reachesEveryone } : {};
  const m = await prisma.adminMessage.create({
    data: {
      ...msg,
      audience: a.to === "one" ? "ONE" : a.to === "group" ? "GROUP" : "EVERYONE",
      toLabel,
      filters,
      timing,
      sendDate: new Date(`${sendDay}T00:00:00Z`),
      createdByEmail: staff.email,
    },
    select: { id: true },
  });
  if (timing !== "NOW") {
    await audit(staff, "message_scheduled", { details: `“${msg.title}” to ${toLabel} (${counts.farmers} farmers), with the ${timing === "MORNING" ? "7am" : "6pm"} reminders on ${sendDay}` });
    revalidatePath(PATH);
    return { ok: true, status: "scheduled", farmers: counts.farmers, phonesSent: 0 };
  }
  const sent = await sendMessage(prisma, m.id, today);
  await audit(staff, "message_sent", { details: `“${msg.title}” to ${toLabel}: ${sent?.farmers ?? 0} farmers, ${sent?.phonesSent ?? 0} phones` });
  revalidatePath(PATH);
  return { ok: true, status: "sent", farmers: sent?.farmers ?? 0, phonesSent: sent?.phonesSent ?? 0 };
}

/** Cancel a message that has not gone out yet. */
export async function cancelMessage(formData: FormData): Promise<void> {
  const staff = await requireStaff({ path: PATH });
  const id = String(formData.get("id") ?? "");
  const m = await prisma.adminMessage.findUnique({ where: { id }, select: { title: true, toLabel: true } });
  const done = await prisma.adminMessage.updateMany({ where: { id, status: "SCHEDULED" }, data: { status: "CANCELLED", cancelledAt: new Date() } });
  if (done.count && m) await audit(staff, "message_cancelled", { details: `“${m.title}” to ${m.toLabel}` });
  revalidatePath(PATH);
}
