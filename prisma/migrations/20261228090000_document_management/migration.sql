-- CreateEnum
CREATE TYPE "DocumentCategory" AS ENUM ('PAN', 'AADHAAR', 'BANK_STATEMENT', 'GST', 'BUSINESS_REGISTRATION', 'INVOICE', 'TAX', 'LEGAL', 'FINANCIAL_STATEMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "DocumentReviewStatus" AS ENUM ('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "document_requests" ADD COLUMN     "category" "DocumentCategory" NOT NULL DEFAULT 'OTHER';

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "category" "DocumentCategory" NOT NULL DEFAULT 'OTHER',
ADD COLUMN     "reviewNote" TEXT,
ADD COLUMN     "reviewStatus" "DocumentReviewStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT;

-- CreateTable
CREATE TABLE "document_comments" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "clientVisible" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "document_comments_documentId_createdAt_idx" ON "document_comments"("documentId", "createdAt");

-- CreateIndex
CREATE INDEX "document_comments_workspaceId_idx" ON "document_comments"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_fileId_key" ON "document_versions"("fileId");

-- CreateIndex
CREATE INDEX "documents_workspaceId_reviewStatus_idx" ON "documents"("workspaceId", "reviewStatus");

-- AddForeignKey
ALTER TABLE "document_comments" ADD CONSTRAINT "document_comments_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_comments" ADD CONSTRAINT "document_comments_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Documents already received through a request have not been reviewed yet
UPDATE "documents" SET "reviewStatus" = 'PENDING' WHERE "id" IN (SELECT "fulfilledById" FROM "document_requests" WHERE "fulfilledById" IS NOT NULL);

-- Hand-written constraints
ALTER TABLE "documents" ADD CONSTRAINT "documents_reviewed" CHECK (("reviewStatus" IN ('APPROVED', 'REJECTED')) = ("reviewedAt" IS NOT NULL));
ALTER TABLE "documents" ADD CONSTRAINT "documents_reject_reason" CHECK ("reviewStatus" <> 'REJECTED' OR length(trim("reviewNote")) > 0);
