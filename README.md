# Bredda

A simple breeding tracker for livestock farmers in Nigeria (pigs, goats, cattle).
Built for cheap Android phones on slow internet: big buttons, few screens, plain English.

Stack: Next.js 16 (App Router), TypeScript, Tailwind CSS 4, Prisma 7, Postgres (Neon), deployed on Vercel.

## What works today

- Sign up and log in with a Nigerian phone number and a 4-digit PIN.
- Stay logged in for a year, renewed on every visit.
- Add, list (grouped by animal type), edit and delete animals.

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

## Next batches

The schema has a comment in the `Animal` model showing where a `BreedingEvent` model links in,
with a dam (mother) and an optional sire (father). Reminders and SMS will build on that.
