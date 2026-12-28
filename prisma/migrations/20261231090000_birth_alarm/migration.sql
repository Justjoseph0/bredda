-- Birth alarm: 3 urgent phone reminders a day around a birth, the farmer's on/off setting, and the
-- dates they put in their phone calendar (to tell them when those dates change).
ALTER TYPE "PushSlot" ADD VALUE 'BIRTH_MORNING';
ALTER TYPE "PushSlot" ADD VALUE 'BIRTH_MIDDAY';
ALTER TYPE "PushSlot" ADD VALUE 'BIRTH_EVENING';

-- AlterEnum
ALTER TYPE "PushKind" ADD VALUE 'BIRTH_ALARM';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "birthAlarm" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "BirthCalendar" (
    "id" TEXT NOT NULL,
    "animalId" TEXT NOT NULL,
    "readyDate" DATE NOT NULL,
    "birthDate" DATE NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clearedAt" TIMESTAMP(3),

    CONSTRAINT "BirthCalendar_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BirthCalendar_animalId_idx" ON "BirthCalendar"("animalId");

-- AddForeignKey
ALTER TABLE "BirthCalendar" ADD CONSTRAINT "BirthCalendar_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

