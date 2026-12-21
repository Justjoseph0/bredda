-- "Not yet" on "Has she given birth?": hide the job until this day. Adds only.
-- AlterTable
ALTER TABLE "Reminder" ADD COLUMN     "snoozedUntil" DATE;

