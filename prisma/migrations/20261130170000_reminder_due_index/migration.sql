
-- DropIndex
DROP INDEX "Reminder_animalId_status_idx";

-- CreateIndex
CREATE INDEX "Reminder_animalId_status_dueDate_idx" ON "Reminder"("animalId", "status", "dueDate");
