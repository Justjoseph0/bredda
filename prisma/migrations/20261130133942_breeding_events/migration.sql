-- CreateEnum
CREATE TYPE "BreedingEventType" AS ENUM ('IN_HEAT', 'SERVED', 'PREGNANCY_CONFIRMED', 'NOT_PREGNANT', 'GAVE_BIRTH');

-- CreateEnum
CREATE TYPE "EventSource" AS ENUM ('MANUAL');

-- CreateTable
CREATE TABLE "BreedingEvent" (
    "id" TEXT NOT NULL,
    "animalId" TEXT NOT NULL,
    "type" "BreedingEventType" NOT NULL,
    "date" DATE NOT NULL,
    "sireId" TEXT,
    "source" "EventSource" NOT NULL DEFAULT 'MANUAL',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BreedingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BreedingEvent_animalId_date_idx" ON "BreedingEvent"("animalId", "date");

-- CreateIndex
CREATE INDEX "BreedingEvent_sireId_idx" ON "BreedingEvent"("sireId");

-- AddForeignKey
ALTER TABLE "BreedingEvent" ADD CONSTRAINT "BreedingEvent_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BreedingEvent" ADD CONSTRAINT "BreedingEvent_sireId_fkey" FOREIGN KEY ("sireId") REFERENCES "Animal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
