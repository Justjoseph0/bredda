-- CreateTable
CREATE TABLE "FarmerDay" (
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "firstAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FarmerDay_pkey" PRIMARY KEY ("userId","date")
);

-- CreateIndex
CREATE INDEX "FarmerDay_date_idx" ON "FarmerDay"("date");

-- AddForeignKey
ALTER TABLE "FarmerDay" ADD CONSTRAINT "FarmerDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

