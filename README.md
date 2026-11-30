# Bredda

A simple breeding tracker for livestock farmers in Nigeria (pigs, goats, sheep, cattle and rabbits).
Built for cheap Android phones on slow internet: big buttons, few screens, plain English.

Stack: Next.js 16 (App Router), TypeScript, Tailwind CSS 4, Prisma 7, Postgres (Neon), deployed on Vercel.

## What works today

- Sign up and log in with a Nigerian phone number and a 4-digit PIN.
- Stay logged in for a year, renewed on every visit.
- Forgot PIN: a 6-digit code by SMS, valid for 10 minutes, then a new PIN.
- Add, list (grouped by animal type), edit and delete animals.
- Record breeding events on female animals: in heat, served (optionally with one of the
  farmer's own males of the same kind), pregnancy confirmed, not pregnant, gave birth.
- Each female shows a status (open, served, pregnant, due soon) and a due date.
  "In heat" and "Served" take two taps from the animal list.
- Each animal has its own page with details, status, due date, upcoming reminders and event history.
- Reminders are created from breeding events and saved as rows with a due date.
  The **Today** screen is the home page after login. It lists reminders due today and overdue,
  grouped by animal, each with a Done button and an Undo for mistaken taps.
- A morning SMS lists each farmer's reminders that are due.

## Setup

1. Install packages:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and fill it in. For Neon, use the pooled URL for
   `DATABASE_URL` and the direct URL for `DATABASE_URL_UNPOOLED`. Generate the pepper with:

   ```bash
   openssl rand -base64 32
   ```

3. Create the first migration and the tables:

   ```bash
   npm run db:migrate -- --name init
   ```

   Commit the new `prisma/migrations` folder.

4. Start the app:

   ```bash
   npm run dev
   ```

## Test data

```bash
npm run seed
```

This creates a test farmer you can log in as with phone **08000000000** and PIN **1234**.
They get 23 pigs, goats, sheep, cattle and rabbits. The females cover every status: open, served, pregnant,
due soon, and one past her due date. Today shows overdue reminders and a heat check due today.

Each female's events are replayed in date order, and reminders are synced as of each event's
date, the same way the app does when a farmer logs events on the day. The script then checks
every female's status and prints what Today will show.

The test farmer gets no reminder SMS, because 08000000000 may belong to a real person.
Run `SEED_SMS=1 npm run seed` to turn them on, for example to watch the daily job print
messages locally.

Running it again deletes only the test farmer and their data, then recreates it.
Other users are never touched. Dates are relative to the day you run it, so rerun it to
refresh the scenarios.

The script refuses to run when `NODE_ENV` or `VERCEL_ENV` is `production`, because the test
account has a well-known PIN. Avoid seeding your live database.

## Deploying to Vercel

- Add `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `PIN_PEPPER`, `CRON_SECRET`, `TERMII_API_KEY`,
  `TERMII_BASE_URL` and `TERMII_SENDER_ID` in the Vercel project settings.
  The Neon integration for Vercel sets the two database URLs for you.
- `vercel.json` schedules the reminder SMS job. Cron only runs on production deployments.
  On the Hobby plan, Vercel may start it any time between 06:00 and 06:59 UTC.
- Run `npm run db:deploy` against the production database whenever a new migration is added.
- `PIN_PEPPER` must never change after launch, or every saved PIN stops working.

## How it fits together

| Area | Where |
| --- | --- |
| Database schema | `prisma/schema.prisma` |
| Sign up, log in, log out | `src/app/actions/auth.ts` |
| Sessions (cookie + database) | `src/lib/session.ts`, `src/proxy.ts` |
| PIN hashing | `src/lib/pin.ts` |
| Phone number parsing | `src/lib/phone.ts` |
| Animal actions | `src/app/actions/animals.ts` |
| Breeding actions | `src/app/actions/breeding.ts` |
| Status and due date rules | `src/lib/breeding.ts` |
| Reminder rules | `src/lib/reminders.ts` |
| Saving reminders | `src/lib/reminder-sync.ts` |
| Done and undo | `src/app/actions/reminders.ts` |
| Sending SMS (Termii or console) | `src/lib/sms.ts` |
| Reminder SMS text | `src/lib/reminder-sms.ts` |
| Daily SMS job | `src/lib/send-reminders.ts`, `src/app/api/cron/send-reminders/route.ts` |
| Forgot PIN | `src/app/actions/pin-reset.ts` |
| Screens | `src/app/` |

### Security notes

- PINs are mixed with a server-side secret (`PIN_PEPPER`) and then hashed with bcrypt.
  A 4-digit PIN alone has only 10,000 values, so the pepper is what protects PINs if the database leaks.
- After 5 wrong PINs, the account is locked for 15 minutes.
- Sessions are random tokens. Only a SHA-256 hash is stored in the database, so a session can be
  ended from the server (log out, or delete its row).
- Every animal query filters by the logged-in farmer, so nobody can see or change another farmer's animals.

### Ages

The app always stores a date of birth. When the farmer only knows the age, the app works out an
approximate date and marks it as estimated, so the age shown keeps going up over time.

### Breeding status

Status comes from the female's latest event, newest date first:

| Latest event | Status | Due date |
| --- | --- | --- |
| None, in heat, not pregnant, gave birth | Open | None |
| Served | Served | Service date plus gestation |
| Pregnancy confirmed | Pregnant | From the last service in the same cycle, if any |

Served or pregnant becomes **Due soon** from 7 days before the due date, and stays that way
until a birth or "not pregnant" is recorded. Gestation: pigs 114 days, goats 150, sheep 150, cattle 283, rabbits 31.

Once an animal has breeding history, its kind and sex can no longer be changed. Deleting a female
deletes her history. Deleting a male keeps the services but removes his name from them.

Every event has a `source` field, set to `MANUAL` for now, so sensor data can be added later.

### Reminders

Reminders are worked out from the female's latest event:

| Latest event | Reminders |
| --- | --- |
| In heat | Check for heat one heat cycle later (none for rabbits) |
| Served | Check for heat one cycle later (none for rabbits), check if pregnant, get ready for birth before the due date |
| Pregnancy confirmed | Only the birth reminder from that cycle's service |
| Not pregnant, gave birth | None |

The days depend on the kind of animal (`REMINDER_TIMING` in `src/lib/reminders.ts`):

| Kind | Heat cycle | Pregnancy check | Get ready for birth | Birth |
| --- | --- | --- | --- | --- |
| Pigs | 21 days | day 28 | 7 days before | day 114 |
| Goats | 21 days | day 28 | 7 days before | day 150 |
| Sheep | 17 days | day 34 (two cycles) | 7 days before | day 150 |
| Cattle | 21 days | day 28 | 7 days before | day 283 |
| Rabbits | none (no heat check) | day 14 (feel for kits) | 3 days before (nest box, day 28) | day 31 |

Every change to an animal's events or details runs `syncReminders` in the same database
transaction. It compares the reminders the animal should have with the saved ones, cancels pending
reminders that no longer apply, and creates missing ones. That keeps reminders right after an event
is deleted, too. A reminder the farmer marked done is never created again.

A new reminder is not created once it is clearly too late to help: heat checks more than 3 days
past, pregnancy checks more than 14 days past, birth reminders once the expected birth date has
passed. This matters when a farmer records an old event. Reminders that already exist stay until
they are done or cancelled.

To create reminders for events recorded before reminders existed (safe to run again):

```bash
npm run reminders:backfill
```

### SMS

All SMS go through Termii's `dnd` (transactional) channel, so they reach numbers on
Do-Not-Disturb. Termii has to switch the DND route on for your account (support@termii.com),
and your sender ID must be registered with them. Each Termii account has its own base URL,
shown on the Termii dashboard.

**Without `TERMII_API_KEY`**, nothing is sent: each SMS is printed to the server console and
logged with status `LOGGED`. That is the easy way to test locally.

**The daily job** (`GET /api/cron/send-reminders`, 06:00 UTC) finds pending reminders due today
or earlier that have not been sent, and sends each farmer one SMS such as:

    Bredda: Sow 12 - check for heat. Goat Ada - birth in 7 days.

- Messages stay in the plain SMS alphabet and under two pages. Long lists end with "+N more in the app".
- Before sending, the job sets `sentAt` on the reminders in one update that only claims unsent
  rows. A second run at the same time claims nothing, so nobody gets the same reminder twice.
- If Termii refuses an SMS, `sentAt` is cleared again and the next run retries it.
  One failure never stops the others.
- Sending does not mark a reminder done. Farmers still tap Done on the Today screen.
- Farmers with `reminderSmsEnabled` off get no reminder SMS. The seed's test farmer has it off.

The route needs `Authorization: Bearer <CRON_SECRET>`, which Vercel sends. To run it by hand:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/send-reminders
```

**Every SMS is logged** in the `SmsLog` table with the farmer, message, status and Termii's reply.
PIN reset codes are masked in the log. To see the latest:

```bash
npm run sms:log            # last 30
npm run sms:log -- failed  # only failures, with Termii's reason
```

### Forgot PIN

The farmer enters their phone number and gets a 6-digit code by SMS.

- The screen looks the same whether or not the number has an account.
- A code works for 10 minutes and only the newest code counts.
- A code stops working after 5 wrong tries.
- A number can ask for at most 3 codes an hour.
- Setting a new PIN clears any PIN lockout and logs out every other phone.

## Performance

Every page load and action logs one line with its time, database round trips and new
connections:

    [perf] page /animals/[id] (full load) 212ms · 3 queries (314ms in db) · 0 new connections

- `PERF_LOG=verbose` also lists each query. `PERF_LOG=0` turns the lines off.
- On Vercel, these lines appear in the function logs.

What keeps it fast:

- **One round trip per relation is avoided.** Prisma's `relationJoins` preview feature loads a
  session with its farmer, or an animal with its events and reminders, in one joined query.
- **Independent queries run together**, for example the animal and the farmer's males on the
  animal page.
- **Saves lock and check the animal in one statement** inside the transaction, instead of
  looking it up first. Editing an animal only rebuilds reminders when kind or sex changed.
- **One database client per server process**, kept on `globalThis`, with idle connections
  kept for 5 minutes so a pause between taps does not reconnect.
- **Partial Prefetching is off** (`next.config.ts`). With it on, every prefetched link ran
  that page's database queries for the farmer, because pages read the session cookie.
- **Links show feedback at once**: tapped cards dim with a spinner, tabs show a bar, and every
  button shows a pending label.
- **`vercel.json` runs the server in Frankfurt (`fra1`)**, next to the Neon database in
  `eu-central-1`. Each database round trip then takes about 1–2ms instead of about 100ms.
  If you move the database, move the region with it.

## Next batches

Ideas not built yet: a setting for farmers to turn reminder SMS off, a limit on reset
requests per device or network, and delivery reports from Termii.

## Design

- **Colours** live in `src/app/globals.css` (`@theme`): `brand-*` deep green, `accent-*` amber, `cream` page background, `ink`/`muted` text. Text colours are dark enough to read outside in sunlight.
- **Font**: Plus Jakarta Sans, Latin subset only (27 KB), self-hosted from `src/app/fonts/` via `next/font/local`. No request to Google Fonts.
- **Logo**: `src/components/Logo.tsx` (also `src/app/icon.svg` for the browser tab).
- **Icons**: inline SVG only (`Icons.tsx`, `AnimalIcon.tsx`), no icon library and no images.
- **Shared pieces**: `AppShell` (logo header + bottom tab bar), `EmptyState`, `ListSkeleton`, `StatusBadge` / `DueStrip`, and button/input classes in `styles.ts`.
- "Overdue" is a display-only badge: a female whose due date has passed without a birth recorded. Her stored status is still "Due soon".

## Installable app (PWA)

No extra packages: Next's built-in `app/manifest.ts` plus a hand-written service worker.

- **Manifest**: `src/app/manifest.ts` (opens on `/today`, standalone, deep green theme). Icons are in `public/icons/` (192 and 512, normal and maskable) and `src/app/apple-icon.png`, all rendered from the logo SVG.
- **Service worker**: `public/sw.js`, registered by `src/components/ServiceWorker.tsx` in production builds only. In `next dev` it unregisters any leftover worker.
  - Caches `/_next/static/*` (hashed, so never stale), the icons, and the offline page.
  - Never caches pages, page data, Server Actions, `/api`, or anything to do with login or sessions. Those always go to the network.
  - When a page can't load because there is no network, it shows `/offline` (`src/app/offline/page.tsx`), which reloads by itself when the phone comes back online.
- **Updates**: every build gets a new `BREDDA_BUILD_ID` (`next.config.ts`), and the worker is registered as `/sw.js?v=<id>`. So each deploy installs a fresh worker and drops the old offline page. `/sw.js` is served with `Cache-Control: no-cache`.
- **Testing** needs `npm run build && npm start` (or a Vercel deploy). Installing on a phone needs HTTPS.

## Settings

`/settings` (the gear in the app header) has an on/off switch for the morning reminder SMS, stored as `User.reminderSmsEnabled` (on by default). The daily cron only texts farmers with it on. It doesn't affect the Today screen or Forgot PIN codes, which always send. Log out is also on this screen.
