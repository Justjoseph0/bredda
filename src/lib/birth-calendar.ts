// "Put birth date in my phone calendar": the "Get ready for birth" day and the birth date, each at
// 7:00 with an alert at 7:00. Pure; relative imports only.
//
// What phones do with it (checked, see the birth-alarm branch notes):
// - iPhone: opening the .ics file shows "Add to Calendar"; the 7:00 alerts in the file are kept.
// - Android: Google Calendar cannot open .ics files, so it gets one link per date instead. It adds
//   its own default alert, usually 30 minutes before, so those events start at 7:30: the alert
//   comes around 7:00.
//   Other calendar apps (Samsung's, for one) open the .ics file and keep its alerts.
// Times are "floating" (no time zone): 7:00 on the phone's own clock, also outside Nigeria.
import type { AnimalTypeValue } from "./animals";
import { addDays } from "./breeding";
import { REMINDER_TIMING } from "./reminders";

export type CalendarDates = { ready: string; birth: string };

/** The two dates for a birth date: "Get ready for birth" is a few days before it. */
export function calendarDates(birthIso: string, animalType: AnimalTypeValue): CalendarDates {
  return { ready: addDays(birthIso, -REMINDER_TIMING[animalType].birthWarningDays), birth: birthIso };
}

export function eventTitles(name: string, animalType: AnimalTypeValue) {
  const days = REMINDER_TIMING[animalType].birthWarningDays;
  return { ready: `Get ready: ${name} gives birth in ${days} days`, birth: `${name} is due to give birth today` };
}

const compact = (iso: string) => iso.replaceAll("-", "");
/** Text for an .ics value: backslash, comma, semicolon and new lines escaped. */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
/** .ics lines may be at most 75 bytes: longer ones are folded. */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let cut = 74;
    while (Buffer.byteLength(rest.slice(0, cut)) > 74) cut--;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

/** The calendar file: both days, 7:00 to 7:30, each with an alert at 7:00. */
export function buildIcs({ uid, name, animalType, dates, link, stamp }: { uid: string; name: string; animalType: AnimalTypeValue; dates: CalendarDates; link: string; stamp: Date }): string {
  const titles = eventTitles(name, animalType);
  const dtstamp = stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const event = (key: "ready" | "birth", iso: string, what: string) => [
    "BEGIN:VEVENT",
    `UID:${uid}-${key}@bredda`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART:${compact(iso)}T070000`,
    `DTEND:${compact(iso)}T073000`,
    `SUMMARY:${esc(titles[key])}`,
    `DESCRIPTION:${esc(`${what}\nOpen Bredda: ${link}`)}`,
    `URL:${link}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(titles[key])}`,
    "TRIGGER;RELATED=START:PT0M",
    "END:VALARM",
    "END:VEVENT",
  ];
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Bredda//Birth dates//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...event("ready", dates.ready, "Prepare a clean, dry place for her and the young ones."),
    ...event("birth", dates.birth, "Check on her often today. In Bredda, say when she gives birth."),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/**
 * Google Calendar's "add this event" page, for one of the days: 7:30 to 8:00 on the phone's clock,
 * so Google Calendar's usual alert (30 minutes before) comes around 7:00.
 */
export function googleCalendarUrl(title: string, iso: string, link: string): string {
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${compact(iso)}T073000/${compact(iso)}T080000`,
    details: `Open Bredda: ${link}`,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

export type SavedCalendar = { id: string; readyDate: Date; birthDate: Date; clearedAt: Date | null };

const isoOf = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Dates the farmer put in the calendar that are now wrong and still ahead: her birth date changed
 * (another crossing date, not pregnant, or she gave birth early). Past dates can stay.
 * `current`: her dates now, or null when no birth is expected.
 */
export function oldCalendarDates(saved: SavedCalendar[], current: CalendarDates | null, todayIso: string): (CalendarDates & { id: string })[] {
  return saved
    .filter((s) => s.clearedAt === null)
    .map((s) => ({ id: s.id, ready: isoOf(s.readyDate), birth: isoOf(s.birthDate) }))
    .filter((s) => (current === null || s.birth !== current.birth) && s.birth >= todayIso);
}

/** Whether these dates are already in the calendar (added and not replaced). */
export function alreadyAdded(saved: SavedCalendar[], current: CalendarDates): boolean {
  return saved.some((s) => s.clearedAt === null && isoOf(s.birthDate) === current.birth);
}
