-- The event recorded by answering a reminder's question, so Undo can remove it. Adds only.
-- AlterTable
ALTER TABLE "Reminder" ADD COLUMN     "resultEventId" TEXT;

-- CreateIndex
CREATE INDEX "Reminder_resultEventId_idx" ON "Reminder"("resultEventId");

-- AddForeignKey
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_resultEventId_fkey" FOREIGN KEY ("resultEventId") REFERENCES "BreedingEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

