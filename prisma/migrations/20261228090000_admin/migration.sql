-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('OWNER', 'SUPPORT');

-- CreateEnum
CREATE TYPE "AdminStep" AS ENUM ('SIGN_IN', 'REAUTH');

-- AlterTable
ALTER TABLE "GoogleLogin" ADD COLUMN     "adminSessionId" TEXT,
ADD COLUMN     "adminStep" "AdminStep",
ADD COLUMN     "backTo" TEXT;

-- CreateTable
CREATE TABLE "Staff" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "StaffRole" NOT NULL,
    "googleSub" TEXT,
    "addedByEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "Staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminSession" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "reauthAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAudit" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "staffEmail" TEXT NOT NULL,
    "staffRole" "StaffRole" NOT NULL,
    "action" TEXT NOT NULL,
    "farmerId" TEXT,
    "farmerLabel" TEXT,
    "details" TEXT,

    CONSTRAINT "AdminAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Staff_email_key" ON "Staff"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Staff_googleSub_key" ON "Staff"("googleSub");

-- CreateIndex
CREATE UNIQUE INDEX "AdminSession_tokenHash_key" ON "AdminSession"("tokenHash");

-- CreateIndex
CREATE INDEX "AdminSession_staffId_idx" ON "AdminSession"("staffId");

-- CreateIndex
CREATE INDEX "AdminAudit_at_idx" ON "AdminAudit"("at");

-- CreateIndex
CREATE INDEX "AdminAudit_staffEmail_at_idx" ON "AdminAudit"("staffEmail", "at");

-- CreateIndex
CREATE INDEX "AdminAudit_action_at_idx" ON "AdminAudit"("action", "at");

-- AddForeignKey
ALTER TABLE "AdminSession" ADD CONSTRAINT "AdminSession_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- History can never be changed: no update, delete or truncate, by anyone using this database.
CREATE FUNCTION "admin_audit_is_read_only"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Admin history cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AdminAudit_no_update_or_delete" BEFORE UPDATE OR DELETE ON "AdminAudit"
  FOR EACH ROW EXECUTE FUNCTION "admin_audit_is_read_only"();
CREATE TRIGGER "AdminAudit_no_truncate" BEFORE TRUNCATE ON "AdminAudit"
  FOR EACH STATEMENT EXECUTE FUNCTION "admin_audit_is_read_only"();
