import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { animalLabel, todayInNigeria } from "@/lib/animals";
import { computeStatus, sortNewestFirst } from "@/lib/breeding";
import { alreadyAdded, buildIcs, calendarDates, eventTitles, googleCalendarUrl } from "@/lib/birth-calendar";

// "Put birth date in my phone calendar" for one of the farmer's animals. Notes which dates were
// added (to say later if they change), then hands over:
//   ?to=ics           the calendar file (iPhone, Samsung and other calendar apps)
//   ?to=google-ready  Google Calendar's "add event" page for the "Get ready for birth" day
//   ?to=google-birth  the same for the birth date
// Only for the farmer's own animal while a birth is expected; otherwise back to her page.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const to = new URL(request.url).searchParams.get("to") ?? "ics";
  const back = new URL(`/animals/${encodeURIComponent(id)}`, request.url);
  const user = await getCurrentUser();
  if (!user) return Response.redirect(new URL("/login", request.url), 303);
  if (!["ics", "google-ready", "google-birth"].includes(to)) return Response.redirect(back, 303);

  const animal = await prisma.animal.findFirst({
    where: { id, userId: user.id, sex: "FEMALE" },
    select: {
      id: true,
      name: true,
      tagNumber: true,
      type: true,
      breedingEvents: { select: { type: true, date: true, createdAt: true } },
      birthCalendars: { select: { id: true, readyDate: true, birthDate: true, clearedAt: true } },
    },
  });
  if (!animal) return Response.redirect(back, 303);
  const today = todayInNigeria();
  const status = computeStatus(sortNewestFirst(animal.breedingEvents), animal.type, today);
  if (!status.dueDate || status.dueDate < today) return Response.redirect(back, 303);

  const dates = calendarDates(status.dueDate, animal.type);
  if (!alreadyAdded(animal.birthCalendars, dates)) {
    await prisma.birthCalendar.create({
      data: { animalId: animal.id, readyDate: new Date(`${dates.ready}T00:00:00Z`), birthDate: new Date(`${dates.birth}T00:00:00Z`) },
      select: { id: true },
    });
  }

  const name = animalLabel(animal);
  const link = back.href;
  if (to === "ics") {
    const ics = buildIcs({ uid: `${animal.id}-${dates.birth}`, name, animalType: animal.type, dates, link, stamp: new Date() });
    return new Response(ics, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `inline; filename="bredda-birth-${dates.birth}.ics"`,
        "Cache-Control": "no-store",
      },
    });
  }
  const titles = eventTitles(name, animal.type);
  const key = to === "google-ready" ? "ready" : "birth";
  return Response.redirect(googleCalendarUrl(titles[key], dates[key], link), 303);
}
