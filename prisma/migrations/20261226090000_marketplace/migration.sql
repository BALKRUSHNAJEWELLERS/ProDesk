-- CreateEnum
CREATE TYPE "BookingParty" AS ENUM ('CLIENT', 'PROFESSIONAL');

-- CreateEnum
CREATE TYPE "ServiceRequestStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ServiceOfferStatus" AS ENUM ('PENDING', 'CHOSEN', 'NOT_CHOSEN', 'WITHDRAWN');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ConsultationStatus" ADD VALUE 'COMPLETED';
ALTER TYPE "ConsultationStatus" ADD VALUE 'NO_SHOW';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Profession" ADD VALUE 'LAWYER';
ALTER TYPE "Profession" ADD VALUE 'BUSINESS_CONSULTANT';
ALTER TYPE "Profession" ADD VALUE 'FINANCIAL_ADVISOR';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "UserRole" ADD VALUE 'LAWYER';
ALTER TYPE "UserRole" ADD VALUE 'BUSINESS_CONSULTANT';
ALTER TYPE "UserRole" ADD VALUE 'FINANCIAL_ADVISOR';

-- AlterTable
-- Hand-edited: keep requested times by renaming instead of dropping the column.
ALTER TABLE "consultation_requests" RENAME COLUMN "preferredAt" TO "startsAt";
ALTER TABLE "consultation_requests" ADD COLUMN     "appointmentId" TEXT,
ADD COLUMN     "endsAt" TIMESTAMP(3),
ADD COLUMN     "feeQuoted" INTEGER,
ADD COLUMN     "mode" "AppointmentMode" NOT NULL DEFAULT 'VIDEO',
ADD COLUMN     "proposedBy" "BookingParty",
ADD COLUMN     "proposedEndsAt" TIMESTAMP(3),
ADD COLUMN     "proposedStartsAt" TIMESTAMP(3),
ADD COLUMN     "responseNote" TEXT;
UPDATE "consultation_requests" SET "endsAt" = "startsAt" + INTERVAL '30 minutes' WHERE "startsAt" IS NOT NULL;

-- AlterTable
ALTER TABLE "professional_profiles" ADD COLUMN     "consultationMinutes" INTEGER NOT NULL DEFAULT 30;

-- CreateTable
CREATE TABLE "availability_rules" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startMin" INTEGER NOT NULL,
    "endMin" INTEGER NOT NULL,

    CONSTRAINT "availability_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_requests" (
    "id" TEXT NOT NULL,
    "clientUserId" TEXT NOT NULL,
    "profession" "Profession" NOT NULL,
    "serviceId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "city" TEXT,
    "budgetMax" INTEGER,
    "neededBy" TIMESTAMP(3),
    "status" "ServiceRequestStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "service_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_offers" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "fee" INTEGER,
    "status" "ServiceOfferStatus" NOT NULL DEFAULT 'PENDING',
    "clientRecordId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "availability_rules_profileId_weekday_idx" ON "availability_rules"("profileId", "weekday");

-- CreateIndex
CREATE INDEX "availability_rules_weekday_idx" ON "availability_rules"("weekday");

-- CreateIndex
CREATE INDEX "service_requests_status_profession_createdAt_idx" ON "service_requests"("status", "profession", "createdAt");

-- CreateIndex
CREATE INDEX "service_requests_clientUserId_createdAt_idx" ON "service_requests"("clientUserId", "createdAt");

-- CreateIndex
CREATE INDEX "service_offers_workspaceId_status_idx" ON "service_offers"("workspaceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "service_offers_requestId_workspaceId_key" ON "service_offers"("requestId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "consultation_requests_appointmentId_key" ON "consultation_requests"("appointmentId");

-- AddForeignKey
ALTER TABLE "availability_rules" ADD CONSTRAINT "availability_rules_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "professional_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_requests" ADD CONSTRAINT "consultation_requests_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_clientUserId_fkey" FOREIGN KEY ("clientUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_offers" ADD CONSTRAINT "service_offers_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "service_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_offers" ADD CONSTRAINT "service_offers_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_offers" ADD CONSTRAINT "service_offers_clientRecordId_fkey" FOREIGN KEY ("clientRecordId") REFERENCES "client_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Hand-written constraints
ALTER TABLE "availability_rules" ADD CONSTRAINT "availability_rules_valid" CHECK ("weekday" BETWEEN 0 AND 6 AND "startMin" >= 0 AND "endMin" <= 1440 AND "endMin" > "startMin");
ALTER TABLE "professional_profiles" ADD CONSTRAINT "professional_profiles_consultation_minutes" CHECK ("consultationMinutes" BETWEEN 15 AND 180);
ALTER TABLE "consultation_requests" ADD CONSTRAINT "consultation_requests_times" CHECK (("startsAt" IS NULL) = ("endsAt" IS NULL) AND ("endsAt" IS NULL OR "endsAt" > "startsAt"));
ALTER TABLE "consultation_requests" ADD CONSTRAINT "consultation_requests_proposal" CHECK (("proposedStartsAt" IS NULL) = ("proposedEndsAt" IS NULL) AND ("proposedStartsAt" IS NULL) = ("proposedBy" IS NULL) AND ("proposedEndsAt" IS NULL OR "proposedEndsAt" > "proposedStartsAt"));
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_budget" CHECK ("budgetMax" IS NULL OR "budgetMax" > 0);
ALTER TABLE "service_offers" ADD CONSTRAINT "service_offers_fee" CHECK ("fee" IS NULL OR "fee" >= 0);
-- At most one chosen professional per request, whatever the application does.
CREATE UNIQUE INDEX "service_offers_one_chosen" ON "service_offers"("requestId") WHERE "status" = 'CHOSEN';
