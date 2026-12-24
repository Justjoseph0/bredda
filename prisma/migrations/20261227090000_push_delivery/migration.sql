-- CreateEnum
CREATE TYPE "PushKind" AS ENUM ('MORNING', 'EVENING', 'TEST');

-- CreateEnum
CREATE TYPE "PushResult" AS ENUM ('SENT', 'GONE', 'FAILED');

-- CreateTable
CREATE TABLE "PushDelivery" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "phoneId" TEXT,
    "kind" "PushKind" NOT NULL,
    "result" "PushResult",
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "shownAt" TIMESTAMP(3),

    CONSTRAINT "PushDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PushDelivery_tokenHash_key" ON "PushDelivery"("tokenHash");

-- CreateIndex
CREATE INDEX "PushDelivery_userId_sentAt_idx" ON "PushDelivery"("userId", "sentAt");

-- CreateIndex
CREATE INDEX "PushDelivery_phoneId_sentAt_idx" ON "PushDelivery"("phoneId", "sentAt");

-- CreateIndex
CREATE INDEX "PushDelivery_sentAt_idx" ON "PushDelivery"("sentAt");

-- AddForeignKey
ALTER TABLE "PushDelivery" ADD CONSTRAINT "PushDelivery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushDelivery" ADD CONSTRAINT "PushDelivery_phoneId_fkey" FOREIGN KEY ("phoneId") REFERENCES "PushSubscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

