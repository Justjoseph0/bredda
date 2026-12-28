-- A record of each daily job's run, for the admin's Needs attention.

-- CreateTable
CREATE TABLE "CronRun" (
    "id" TEXT NOT NULL,
    "job" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "summary" JSONB,

    CONSTRAINT "CronRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CronRun_date_idx" ON "CronRun"("date");

-- CreateIndex
CREATE UNIQUE INDEX "CronRun_job_date_key" ON "CronRun"("job", "date");

