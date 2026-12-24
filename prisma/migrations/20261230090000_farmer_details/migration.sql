-- AlterTable
ALTER TABLE "User" ADD COLUMN     "blockedAt" TIMESTAMP(3),
ADD COLUMN     "blockedReason" TEXT,
ADD COLUMN     "name" TEXT,
ADD COLUMN     "profileAskedAt" TIMESTAMP(3),
ADD COLUMN     "state" TEXT;

