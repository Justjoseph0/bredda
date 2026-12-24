import "server-only";
import { prisma } from "@/lib/db";
import { jobState } from "@/lib/push-messages";
import { jobDate } from "@/lib/reminders";
import type { Prisma } from "@/generated/prisma/client";

/** What a job needs to tell whether it is open and late, the way the farmer's Today page does. */
export const jobSelect = {
  id: true,
  type: true,
  dueDate: true,
  status: true,
  snoozedUntil: true,
  resultEventId: true,
  animal: {
    select: {
      id: true,
      userId: true,
      name: true,
      tagNumber: true,
      type: true,
      breedingEvents: {
        select: { type: true, date: true, createdAt: true },
        orderBy: [{ date: "desc" as const }, { createdAt: "desc" as const }],
        take: 20,
      },
    },
  },
} satisfies Prisma.ReminderSelect;

/** Jobs still waiting (same rules as Today), with their day and whether it has passed. */
export async function openJobs(today: string, users: Prisma.UserWhereInput) {
  const rows = await prisma.reminder.findMany({
    where: {
      animal: { user: users },
      OR: [{ status: "PENDING" }, { type: "BIRTH_DUE", status: "DONE", resultEventId: null }],
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
    select: jobSelect,
  });
  const out = [];
  for (const r of rows) {
    const due = r.dueDate.toISOString().slice(0, 10);
    // Future jobs are open too (they just are not due); jobState only answers for today and before.
    const state = due <= today ? jobState(r, today) : r.status === "PENDING" ? "open" : "closed";
    if (state === "closed") continue;
    const snoozed = r.snoozedUntil?.toISOString().slice(0, 10) ?? null;
    const on = jobDate(r.type, due, r.animal.type, today, snoozed);
    out.push({ ...r, on, snoozed: state === "snoozed", late: state === "open" && on < today });
  }
  return out;
}

/** Jobs late right now, and how many each farmer has. */
export async function lateJobs(today: string, users: Prisma.UserWhereInput) {
  const rows = await prisma.reminder.findMany({
    where: {
      dueDate: { lt: new Date(`${today}T00:00:00Z`) },
      animal: { user: users },
      OR: [{ status: "PENDING" }, { type: "BIRTH_DUE", status: "DONE", resultEventId: null }],
    },
    select: jobSelect,
  });
  const byFarmer = new Map<string, number>();
  let jobs = 0;
  for (const r of rows) {
    if (jobState(r, today) !== "open") continue;
    const due = r.dueDate.toISOString().slice(0, 10);
    const snoozed = r.snoozedUntil?.toISOString().slice(0, 10) ?? null;
    if (jobDate(r.type, due, r.animal.type, today, snoozed) < today) {
      jobs++;
      byFarmer.set(r.animal.userId, (byFarmer.get(r.animal.userId) ?? 0) + 1);
    }
  }
  return { jobs, byFarmer };
}
