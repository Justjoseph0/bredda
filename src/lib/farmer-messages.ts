// Messages from Bredda staff to farmers: who a message is for, when it may go out, sending it (a
// phone notification to each phone signed up for reminders, and a copy inside Bredda for every
// farmer it is for), and its numbers. Relative imports only: the daily jobs and the admin use it.
import type { Prisma, PrismaClient } from "../generated/prisma/client";
import { ANIMAL_TYPES, type AnimalTypeValue } from "./animals";
import { addDays } from "./breeding";
import { pushConfig, sendToPhone } from "./push";
import { normalizeNigerianPhone } from "./phone";
import { STATE_CHOICES } from "./states";

export const TITLE_MAX = 40;
export const TEXT_MAX = 140;
/** Not active: has not opened Bredda in this many days (the same as the Farmers list). */
export const NOT_ACTIVE_DAYS = 14;
/** Nothing goes to farmers from 21:00 to 07:00 in Lagos. */
export const QUIET_FROM = 21;
export const QUIET_UNTIL = 7;

/** The pages a message can open. */
export const MESSAGE_PAGES = [
  { url: "/today", label: "Today" },
  { url: "/animals", label: "My animals" },
  { url: "/messages", label: "Messages (the bell)" },
  { url: "/settings", label: "Settings" },
] as const;
export type MessagePageUrl = (typeof MESSAGE_PAGES)[number]["url"];

export type AudienceInput =
  | { to: "one"; userId: string }
  | { to: "group"; type: AnimalTypeValue | ""; state: string; notActive: boolean }
  | { to: "everyone" };

/** Checks what the admin form sent: only known kinds, animal types, states; null if not valid. */
export function readAudience(raw: unknown): AudienceInput | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (r.to === "everyone") return { to: "everyone" };
  if (r.to === "one" && typeof r.userId === "string" && /^[\w-]{1,40}$/.test(r.userId)) return { to: "one", userId: r.userId };
  if (r.to === "group") {
    const type = typeof r.type === "string" && (ANIMAL_TYPES as readonly string[]).includes(r.type) ? (r.type as AnimalTypeValue) : "";
    const state = typeof r.state === "string" && (r.state === "none" || STATE_CHOICES.includes(r.state)) ? r.state : "";
    return { to: "group", type, state, notActive: r.notActive === true };
  }
  return null;
}

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** The farmers a message is for. Blocked farmers never get one. */
export function audienceWhere(a: AudienceInput | { to: "test"; userIds: string[] }, todayIso: string): Prisma.UserWhereInput {
  const and: Prisma.UserWhereInput[] = [{ blockedAt: null }];
  if (a.to === "one") and.push({ id: a.userId });
  if (a.to === "test") and.push({ id: { in: a.userIds } });
  if (a.to === "group") {
    if (a.type) and.push({ animals: { some: { type: a.type } } });
    if (a.state) and.push({ state: a.state === "none" ? null : a.state });
    if (a.notActive) and.push({ farmerDays: { none: { date: { gte: day(addDays(todayIso, -(NOT_ACTIVE_DAYS - 1))) } } } });
  }
  return { AND: and };
}

/** How many farmers it is for (all see it in Bredda), how many of them have a phone, and the phones. */
export async function countAudience(prisma: PrismaClient, where: Prisma.UserWhereInput) {
  const now = new Date();
  const [farmers, farmersWithPhone, phones] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.count({ where: { AND: [where, { pushPhones: { some: { session: { expiresAt: { gt: now } } } } }] } }),
    prisma.pushSubscription.count({ where: { user: where, session: { expiresAt: { gt: now } } } }),
  ]);
  return { farmers, farmersWithPhone, phones };
}

/** "Pigs · Oyo · not active", "Everyone in Bredda". */
export function groupLabel(a: Extract<AudienceInput, { to: "group" }>, typeLabel: (t: AnimalTypeValue) => string): string {
  const parts = [a.type ? typeLabel(a.type) : "", a.state === "none" ? "No state given" : a.state, a.notActive ? `Not active for ${NOT_ACTIVE_DAYS} days` : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Everyone in Bredda";
}

/** The hour in Lagos (0-23). */
export const lagosHour = (now = new Date()) => (now.getUTCHours() + 1) % 24;
export const isQuietTime = (now = new Date()) => lagosHour(now) >= QUIET_FROM || lagosHour(now) < QUIET_UNTIL;

/**
 * The day "with the 7am reminders" or "with the 6pm reminders" means: today if that job has not
 * started yet in Lagos, else tomorrow. A message whose day has passed goes with the next run.
 */
export function slotDate(timing: "MORNING" | "EVENING", todayIso: string, now = new Date()): string {
  const startsAt = timing === "MORNING" ? 7 : 18;
  return lagosHour(now) < startsAt ? todayIso : addDays(todayIso, 1);
}

/** Staff's own farmer accounts (ADMIN_TEST_ACCOUNTS): "Send to me first" goes to these. */
export async function ownAccountIds(prisma: PrismaClient): Promise<string[]> {
  const entries = (process.env.ADMIN_TEST_ACCOUNTS ?? "").split(",").map((e) => e.trim()).filter(Boolean);
  const emails = entries.filter((e) => e.includes("@")).map((e) => e.toLowerCase());
  const phones = entries.filter((e) => !e.includes("@")).map(normalizeNigerianPhone).filter((p): p is string => !!p);
  if (!emails.length && !phones.length) return [];
  const users = await prisma.user.findMany({
    where: { OR: [{ phone: { in: phones } }, { googleEmail: { in: emails, mode: "insensitive" } }] },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

type StoredFilters = { userId?: string; userIds?: string[]; type?: AnimalTypeValue | ""; state?: string; notActive?: boolean };

/** The farmers a saved message is for, worked out when it goes out (a group can have grown). */
function savedAudience(m: { audience: string; filters: Prisma.JsonValue }): AudienceInput | { to: "test"; userIds: string[] } {
  const f = (m.filters ?? {}) as StoredFilters;
  if (m.audience === "ONE") return { to: "one", userId: f.userId ?? "" };
  if (m.audience === "TEST") return { to: "test", userIds: f.userIds ?? [] };
  if (m.audience === "GROUP") return { to: "group", type: f.type ?? "", state: f.state ?? "", notActive: !!f.notActive };
  return { to: "everyone" };
}

const CONCURRENCY = 5;

/**
 * Sends one message now: the copy inside Bredda for each farmer it is for, then the notification
 * to each of their phones with a valid login. Claimed first (SCHEDULED to SENDING), so it can
 * never go out twice. Returns null when it was not waiting to be sent.
 */
export async function sendMessage(prisma: PrismaClient, messageId: string, todayIso: string) {
  const claimed = await prisma.adminMessage.updateMany({ where: { id: messageId, status: "SCHEDULED" }, data: { status: "SENDING" } });
  if (claimed.count === 0) return null;
  const m = await prisma.adminMessage.findUniqueOrThrow({ where: { id: messageId } });
  const users = await prisma.user.findMany({ where: audienceWhere(savedAudience(m), todayIso), select: { id: true } });
  const ids = users.map((u) => u.id);
  if (ids.length) {
    await prisma.farmerMessage.createMany({ data: ids.map((userId) => ({ messageId, userId })), skipDuplicates: true });
  }

  let phonesSent = 0;
  let phonesFailed = 0;
  const config = pushConfig();
  if (config && ids.length) {
    const phones = await prisma.pushSubscription.findMany({
      where: { userId: { in: ids }, session: { expiresAt: { gt: new Date() } } },
      select: { id: true, userId: true, endpoint: true, p256dh: true, auth: true },
    });
    const payload = { title: m.title, body: m.body, url: m.url, tag: `bredda-message-${m.id}` };
    for (let i = 0; i < phones.length; i += CONCURRENCY) {
      const results = await Promise.all(phones.slice(i, i + CONCURRENCY).map((p) => sendToPhone(prisma, config, p, payload, "MESSAGE", { messageId })));
      phonesSent += results.filter((r) => r === "sent").length;
      phonesFailed += results.filter((r) => r !== "sent").length;
    }
  }
  await prisma.adminMessage.update({
    where: { id: messageId },
    data: { status: "SENT", sentAt: new Date(), farmers: ids.length, phonesSent, phonesFailed },
    select: { id: true },
  });
  return { farmers: ids.length, phonesSent, phonesFailed };
}

/** The 7am or 6pm job: sends every message waiting for it (today's, and any whose day has passed). */
export async function sendScheduledMessages(prisma: PrismaClient, timing: "MORNING" | "EVENING", todayIso: string) {
  const due = await prisma.adminMessage.findMany({
    where: { status: "SCHEDULED", timing, sendDate: { lte: day(todayIso) } },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  let sent = 0;
  for (const { id } of due) {
    try {
      if (await sendMessage(prisma, id, todayIso)) sent++;
    } catch (e) {
      console.error(`Message ${id} could not be sent:`, e);
    }
  }
  return { messages: due.length, sent };
}

/** Per message: phones it reached, shown and tapped; farmers it is for inside Bredda, and read. */
export async function messageNumbers(prisma: PrismaClient, ids: string[]) {
  if (!ids.length) return new Map<string, { phones: number; shown: number; tapped: number; inBredda: number; read: number }>();
  const [phones, shown, tapped, inBredda, read] = await Promise.all([
    prisma.pushDelivery.groupBy({ by: ["messageId"], where: { messageId: { in: ids }, result: "SENT" }, _count: { _all: true } }),
    prisma.pushDelivery.groupBy({ by: ["messageId"], where: { messageId: { in: ids }, shownAt: { not: null } }, _count: { _all: true } }),
    prisma.pushDelivery.groupBy({ by: ["messageId"], where: { messageId: { in: ids }, tappedAt: { not: null } }, _count: { _all: true } }),
    prisma.farmerMessage.groupBy({ by: ["messageId"], where: { messageId: { in: ids } }, _count: { _all: true } }),
    prisma.farmerMessage.groupBy({ by: ["messageId"], where: { messageId: { in: ids }, readAt: { not: null } }, _count: { _all: true } }),
  ]);
  const of = (rows: { messageId: string | null; _count: { _all: number } }[]) => new Map(rows.map((r) => [r.messageId ?? "", r._count._all]));
  const [p, s, t, b, r] = [of(phones), of(shown), of(tapped), of(inBredda), of(read)];
  return new Map(ids.map((id) => [id, { phones: p.get(id) ?? 0, shown: s.get(id) ?? 0, tapped: t.get(id) ?? 0, inBredda: b.get(id) ?? 0, read: r.get(id) ?? 0 }]));
}
