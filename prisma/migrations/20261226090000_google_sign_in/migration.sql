-- "Continue with Google": an account can have a phone number and PIN, a Google account, or both.
-- Every existing account has a phone and PIN, so both checks below hold for all of them.

-- AlterEnum
ALTER TYPE "CodePurpose" ADD VALUE 'ADD_PHONE';
ALTER TYPE "SmsPurpose" ADD VALUE 'ADD_PHONE';

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "phone" DROP NOT NULL,
ALTER COLUMN "pinHash" DROP NOT NULL,
ADD COLUMN "googleSub" TEXT,
ADD COLUMN "googleEmail" TEXT;

-- Not in schema.prisma (Prisma cannot describe them): every account can log in somehow, and a
-- phone number always has a PIN (and a PIN a phone number).
ALTER TABLE "User" ADD CONSTRAINT "User_has_login" CHECK ("phone" IS NOT NULL OR "googleSub" IS NOT NULL);
ALTER TABLE "User" ADD CONSTRAINT "User_phone_has_pin" CHECK (("phone" IS NULL) = ("pinHash" IS NULL));

-- CreateIndex
CREATE UNIQUE INDEX "User_googleSub_key" ON "User"("googleSub");

-- CreateTable
CREATE TABLE "GoogleLogin" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "verifier" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "linkUserId" TEXT,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoogleLogin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GoogleLogin_tokenHash_key" ON "GoogleLogin"("tokenHash");

-- CreateIndex
CREATE INDEX "GoogleLogin_createdAt_idx" ON "GoogleLogin"("createdAt");

-- CreateIndex
CREATE INDEX "GoogleLogin_linkUserId_idx" ON "GoogleLogin"("linkUserId");

-- AddForeignKey
ALTER TABLE "GoogleLogin" ADD CONSTRAINT "GoogleLogin_linkUserId_fkey" FOREIGN KEY ("linkUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
