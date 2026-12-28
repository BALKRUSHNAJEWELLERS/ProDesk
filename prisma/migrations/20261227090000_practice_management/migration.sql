-- CreateEnum
CREATE TYPE "TaskRecurrence" AS ENUM ('WEEKLY', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "OfferingStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "EngagementStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED');

-- DropForeignKey
ALTER TABLE "workspace_services" DROP CONSTRAINT "workspace_services_serviceId_fkey";

-- AlterTable
ALTER TABLE "client_records" ADD COLUMN     "address" TEXT,
ADD COLUMN     "businessName" TEXT,
ADD COLUMN     "contactPerson" TEXT,
ADD COLUMN     "gstin" TEXT,
ADD COLUMN     "pan" TEXT;

-- AlterTable
ALTER TABLE "document_requests" ADD COLUMN     "position" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "workflowId" TEXT;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "checklist" JSONB,
ADD COLUMN     "clientServiceId" TEXT,
ADD COLUMN     "nextTaskId" TEXT,
ADD COLUMN     "notifyClient" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "position" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "recurAnchor" TIMESTAMP(3),
ADD COLUMN     "recurUntil" TIMESTAMP(3),
ADD COLUMN     "recurrence" "TaskRecurrence",
ADD COLUMN     "workflowId" TEXT;

-- AlterTable
ALTER TABLE "workspace_services" ADD COLUMN     "deliverables" TEXT[],
ADD COLUMN     "name" TEXT,
ADD COLUMN     "status" "OfferingStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "templateId" TEXT,
ALTER COLUMN "serviceId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "client_notes" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "clientRecordId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_services" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "clientRecordId" TEXT NOT NULL,
    "workspaceServiceId" TEXT,
    "name" TEXT NOT NULL,
    "fee" INTEGER,
    "deliverables" JSONB NOT NULL,
    "status" "EngagementStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "dueAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "client_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflows" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "clientRecordId" TEXT NOT NULL,
    "templateId" TEXT,
    "clientServiceId" TEXT,
    "name" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflows_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "client_notes_clientRecordId_createdAt_idx" ON "client_notes"("clientRecordId", "createdAt");

-- CreateIndex
CREATE INDEX "client_services_clientRecordId_idx" ON "client_services"("clientRecordId");

-- CreateIndex
CREATE INDEX "client_services_workspaceId_status_idx" ON "client_services"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "workflows_clientRecordId_idx" ON "workflows"("clientRecordId");

-- CreateIndex
CREATE INDEX "workflows_workspaceId_createdAt_idx" ON "workflows"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "client_records_workspaceId_gstin_idx" ON "client_records"("workspaceId", "gstin");

-- CreateIndex
CREATE INDEX "document_requests_workflowId_idx" ON "document_requests"("workflowId");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_nextTaskId_key" ON "tasks"("nextTaskId");

-- CreateIndex
CREATE INDEX "tasks_workflowId_idx" ON "tasks"("workflowId");

-- CreateIndex
CREATE INDEX "tasks_clientServiceId_idx" ON "tasks"("clientServiceId");

-- AddForeignKey
ALTER TABLE "workspace_services" ADD CONSTRAINT "workspace_services_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_services" ADD CONSTRAINT "workspace_services_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "task_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflows"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflows"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_clientServiceId_fkey" FOREIGN KEY ("clientServiceId") REFERENCES "client_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_nextTaskId_fkey" FOREIGN KEY ("nextTaskId") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_notes" ADD CONSTRAINT "client_notes_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_notes" ADD CONSTRAINT "client_notes_clientRecordId_fkey" FOREIGN KEY ("clientRecordId") REFERENCES "client_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_services" ADD CONSTRAINT "client_services_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_services" ADD CONSTRAINT "client_services_clientRecordId_fkey" FOREIGN KEY ("clientRecordId") REFERENCES "client_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_services" ADD CONSTRAINT "client_services_workspaceServiceId_fkey" FOREIGN KEY ("workspaceServiceId") REFERENCES "workspace_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_clientRecordId_fkey" FOREIGN KEY ("clientRecordId") REFERENCES "client_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "task_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_clientServiceId_fkey" FOREIGN KEY ("clientServiceId") REFERENCES "client_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Hand-written constraints
-- Only catalogue services that are being offered can appear in the public directory.
ALTER TABLE "workspace_services" ADD CONSTRAINT "workspace_services_listing" CHECK (NOT "isListed" OR ("serviceId" IS NOT NULL AND "status" = 'ACTIVE'));
ALTER TABLE "workspace_services" ADD CONSTRAINT "workspace_services_named" CHECK ("serviceId" IS NOT NULL OR "name" IS NOT NULL);
ALTER TABLE "client_records" ADD CONSTRAINT "client_records_pan" CHECK ("pan" IS NULL OR "pan" ~ '^[A-Z]{5}[0-9]{4}[A-Z]$');
ALTER TABLE "client_records" ADD CONSTRAINT "client_records_gstin" CHECK ("gstin" IS NULL OR "gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$');
ALTER TABLE "client_services" ADD CONSTRAINT "client_services_fee" CHECK ("fee" IS NULL OR "fee" >= 0);
ALTER TABLE "client_services" ADD CONSTRAINT "client_services_completed" CHECK (("status" = 'COMPLETED') = ("completedAt" IS NOT NULL));
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_recurrence" CHECK ("recurrence" IS NULL OR ("dueAt" IS NOT NULL AND "recurAnchor" IS NOT NULL));
