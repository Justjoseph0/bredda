# Bredda

A simple breeding tracker for livestock farmers in Nigeria (pigs, goats, cattle).
Built for cheap Android phones on slow internet: big buttons, few screens, plain English.

Stack: Next.js 16 (App Router), TypeScript, Tailwind CSS 4, Prisma 7, Postgres (Neon), deployed on Vercel.

## What works today

- Sign up and log in with a Nigerian phone number and a 4-digit PIN.
- Stay logged in for a year, renewed on every visit.
- Add, list (grouped by animal type), edit and delete animals.
- Record breeding events on female animals: in heat, served (optionally with one of the
  farmer's own males of the same kind), pregnancy confirmed, not pregnant, gave birth.
- Each female shows a status (open, served, pregnant, due soon) and a due date.
  "In heat" and "Served" take two taps from the animal list.
- Each animal has its own page with details, status, due date, upcoming reminders and event history.
- Reminders are created from breeding events and saved as rows with a due date.
  The **Today** screen is the home page after login. It lists reminders due today and overdue,
  grouped by animal, each with a Done button and an Undo for mistaken taps.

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
They get 16 pigs, goats and cattle. The females cover every status: open, served, pregnant,
due soon, and one past her due date. Today shows overdue reminders and a heat check due today.

Each female's events are replayed in date order, and reminders are synced as of each event's
date, the same way the app does when a farmer logs events on the day. The script then checks
every female's status and prints what Today will show.

Running it again deletes only the test farmer and their data, then recreates it.
Other users are never touched. Dates are relative to the day you run it, so rerun it to
refresh the scenarios.

The script refuses to run when `NODE_ENV` or `VERCEL_ENV` is `production`, because the test
account has a well-known PIN. Avoid seeding your live database.

## Deploying to Vercel

- Add `DATABASE_URL`, `DATABASE_URL_UNPOOLED` and `PIN_PEPPER` in the Vercel project settings.
  The Neon integration for Vercel sets the two database URLs for you.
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
until a birth or "not pregnant" is recorded. Gestation: pigs 114 days, goats 150, cattle 283.

Once an animal has breeding history, its kind and sex can no longer be changed. Deleting a female
deletes her history. Deleting a male keeps the services but removes his name from them.

Every event has a `source` field, set to `MANUAL` for now, so sensor data can be added later.

### Reminders

Reminders are worked out from the female's latest event:

| Latest event | Reminders |
| --- | --- |
| In heat | Check for heat 21 days later |
| Served | Check for heat on day 21, check if pregnant on day 28, get ready for birth 7 days before the due date |
| Pregnancy confirmed | Only the birth reminder from that cycle's service |
| Not pregnant, gave birth | None |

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

## Next batches

SMS: a daily job can send pending reminders where `dueDate` is today or earlier.
The `Reminder` table has an index on `status, dueDate` for that query.
