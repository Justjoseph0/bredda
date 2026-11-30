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
- Each animal has its own page with details, status, due date and event history.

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

## Next batches

Reminders and SMS will build on the breeding events and due dates.
