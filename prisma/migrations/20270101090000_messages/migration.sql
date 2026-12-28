-- Messages from Bredda staff: a phone notification and a message inside Bredda (behind the bell).
-- Phone deliveries also record taps and which message they carried.

-- CreateEnum
CREATE TYPE "MessageAudience" AS ENUM ('ONE', 'GROUP', 'EVERYONE', 'TEST');

-- CreateEnum
CREATE TYPE "MessageTiming" AS ENUM ('NOW', 'MORNING', 'EVENING');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('SCHEDULED', 'SENDING', 'SENT', 'CANCELLED');

-- AlterEnum
ALTER TYPE "PushKind" ADD VALUE 'MESSAGE';

-- AlterTable
ALTER TABLE "PushDelivery" ADD COLUMN     "messageId" TEXT,
ADD COLUMN     "tappedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AdminMessage" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "audience" "MessageAudience" NOT NULL,
    "toLabel" TEXT NOT NULL,
    "filters" JSONB,
    "timing" "MessageTiming" NOT NULL,
    "sendDate" DATE,
    "status" "MessageStatus" NOT NULL DEFAULT 'SCHEDULED',
    "createdByEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "farmers" INTEGER NOT NULL DEFAULT 0,
    "phonesSent" INTEGER NOT NULL DEFAULT 0,
    "phonesFailed" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AdminMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FarmerMessage" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),
    "dismissedAt" TIMESTAMP(3),

    CONSTRAINT "FarmerMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdminMessage_status_sendDate_idx" ON "AdminMessage"("status", "sendDate");

-- CreateIndex
CREATE INDEX "AdminMessage_createdAt_idx" ON "AdminMessage"("createdAt");

-- CreateIndex
CREATE INDEX "FarmerMessage_userId_createdAt_idx" ON "FarmerMessage"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FarmerMessage_messageId_userId_key" ON "FarmerMessage"("messageId", "userId");

-- CreateIndex
CREATE INDEX "PushDelivery_messageId_idx" ON "PushDelivery"("messageId");

-- AddForeignKey
ALTER TABLE "PushDelivery" ADD CONSTRAINT "PushDelivery_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "AdminMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FarmerMessage" ADD CONSTRAINT "FarmerMessage_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "AdminMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FarmerMessage" ADD CONSTRAINT "FarmerMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

