-- CreateEnum
CREATE TYPE "ReminderType" AS ENUM ('HEAT_CHECK', 'PREGNANCY_CHECK', 'BIRTH_DUE');

-- CreateEnum
CREATE TYPE "ReminderStatus" AS ENUM ('PENDING', 'DONE', 'CANCELLED');

-- CreateTable
CREATE TABLE "Reminder" (
    "id" TEXT NOT NULL,
    "animalId" TEXT NOT NULL,
    "type" "ReminderType" NOT NULL,
    "dueDate" DATE NOT NULL,
    "status" "ReminderStatus" NOT NULL DEFAULT 'PENDING',
    "sourceEventId" TEXT,
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Reminder_status_dueDate_idx" ON "Reminder"("status", "dueDate");

-- CreateIndex
CREATE INDEX "Reminder_animalId_status_idx" ON "Reminder"("animalId", "status");

-- CreateIndex
CREATE INDEX "Reminder_sourceEventId_idx" ON "Reminder"("sourceEventId");

-- AddForeignKey
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_sourceEventId_fkey" FOREIGN KEY ("sourceEventId") REFERENCES "BreedingEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
