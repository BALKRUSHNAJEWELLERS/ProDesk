-- CreateEnum
CREATE TYPE "BillingInterval" AS ENUM ('MONTHLY', 'ANNUAL');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'PAST_DUE', 'EXPIRED');

-- CreateEnum
CREATE TYPE "SubscriptionSource" AS ENUM ('MANUAL', 'GATEWAY');

-- AlterTable
-- One word for one thing: people are asked for the financial year. Assessment year 2026-27 is financial year 2025-26.
ALTER TABLE "itr_enquiries" RENAME COLUMN "assessmentYear" TO "financialYear";
UPDATE "itr_enquiries" SET "financialYear" =
  (left("financialYear", 4)::int - 1)::text || '-' || lpad((left("financialYear", 4)::int % 100)::text, 2, '0');
ALTER TABLE "itr_enquiries" ADD COLUMN     "adminNote" TEXT,
ADD COLUMN     "consentAt" TIMESTAMP(3),
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "verification_submissions" ADD COLUMN     "checks" TEXT[],
ADD COLUMN     "qualifications" TEXT[];
UPDATE "verification_submissions" v SET "qualifications" = p."qualifications"
  FROM "professional_profiles" p WHERE p."id" = v."profileId";

-- CreateTable
CREATE TABLE "platform_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "plans" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "monthlyPaise" INTEGER,
    "annualPaise" INTEGER,
    "maxMembers" INTEGER,
    "maxStorageMb" INTEGER,
    "maxClients" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "source" "SubscriptionSource" NOT NULL,
    "interval" "BillingInterval",
    "anchorAt" TIMESTAMP(3) NOT NULL,
    "currentPeriodStart" TIMESTAMP(3) NOT NULL,
    "currentPeriodEnd" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "scheduledPlanId" TEXT,
    "scheduledInterval" "BillingInterval",
    "gateway" TEXT,
    "gatewaySubscriptionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_events" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "planId" TEXT,
    "previousPlanId" TEXT,
    "actorId" TEXT,
    "gatewayEventId" TEXT,
    "amountPaise" INTEGER,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "plans_rank_key" ON "plans"("rank");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_workspaceId_key" ON "subscriptions"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_gatewaySubscriptionId_key" ON "subscriptions"("gatewaySubscriptionId");

-- CreateIndex
CREATE INDEX "subscriptions_status_currentPeriodEnd_idx" ON "subscriptions"("status", "currentPeriodEnd");

-- CreateIndex
CREATE INDEX "subscriptions_planId_idx" ON "subscriptions"("planId");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_events_gatewayEventId_key" ON "subscription_events"("gatewayEventId");

-- CreateIndex
CREATE INDEX "subscription_events_workspaceId_createdAt_idx" ON "subscription_events"("workspaceId", "createdAt");

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_scheduledPlanId_fkey" FOREIGN KEY ("scheduledPlanId") REFERENCES "plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_events" ADD CONSTRAINT "subscription_events_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules the application also checks
ALTER TABLE "plans" ADD CONSTRAINT "plans_amounts" CHECK (
  COALESCE("monthlyPaise", 1) > 0 AND COALESCE("annualPaise", 1) > 0 AND
  COALESCE("maxMembers", 1) > 0 AND COALESCE("maxStorageMb", 1) > 0 AND COALESCE("maxClients", 1) > 0);
-- Something paid for always has an interval, an end date and a provider
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_paid_complete" CHECK (
  "source" = 'MANUAL' OR
  ("interval" IS NOT NULL AND "currentPeriodEnd" IS NOT NULL AND "gateway" IS NOT NULL AND "gatewaySubscriptionId" IS NOT NULL));

-- The plans themselves. Prices are left empty (not on sale) until the business sets them under Admin > Plans.
INSERT INTO "plans" ("id", "name", "description", "rank", "maxMembers", "maxStorageMb", "maxClients") VALUES
  ('free', 'Free', 'A verified profile and the basics for a new practice.', 0, 1, 1024, 5),
  ('practice', 'Practice', 'For a professional working alone.', 10, 1, 20480, NULL),
  ('firm', 'Firm', 'For a firm with staff.', 20, 15, 204800, NULL),
  ('enterprise', 'Enterprise', 'For large firms, by agreement.', 30, NULL, NULL, NULL);
