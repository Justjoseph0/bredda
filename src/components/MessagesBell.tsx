import { Suspense } from "react";
import Link from "next/link";
import { BellIcon } from "./Icons";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

// The bell beside Settings: messages from Bredda and the phone reminders, with the number not yet
// read. Shows a plain bell until the number has loaded.

const look = (active: boolean) =>
  `relative flex h-12 w-12 items-center justify-center rounded-full transition-colors active:bg-black/5 ${active ? "bg-brand-50 text-brand-800" : "text-muted"}`;

export function MessagesBell({ active = false }: { active?: boolean }) {
  // On Messages itself everything on screen is being read: no number.
  if (active) return <Bell active unread={0} />;
  return (
    <Suspense fallback={<Bell active={active} unread={0} />}>
      <WithCount active={active} />
    </Suspense>
  );
}

async function WithCount({ active }: { active: boolean }) {
  const user = await getCurrentUser();
  const unread = user ? await prisma.farmerMessage.count({ where: { userId: user.id, readAt: null } }) : 0;
  return <Bell active={active} unread={unread} />;
}

function Bell({ active, unread }: { active: boolean; unread: number }) {
  return (
    <Link href="/messages" aria-label={unread ? `Messages, ${unread} new` : "Messages"} aria-current={active ? "page" : undefined} className={look(active)}>
      <BellIcon className="h-6 w-6" />
      {unread > 0 && (
        <span className="absolute right-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-800 px-1 text-xs font-extrabold text-white ring-2 ring-paper">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Link>
  );
}
