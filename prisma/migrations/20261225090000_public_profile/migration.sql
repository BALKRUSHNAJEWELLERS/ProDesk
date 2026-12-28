-- DropIndex
DROP INDEX "professional_profiles_isListed_idx";

-- AlterTable
ALTER TABLE "professional_profiles" ADD COLUMN     "acceptingClients" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "availabilityNote" TEXT,
ADD COLUMN     "expertise" TEXT[],
ADD COLUMN     "photoFileId" TEXT,
ADD COLUMN     "qualifications" TEXT[];

-- CreateIndex
CREATE UNIQUE INDEX "professional_profiles_photoFileId_key" ON "professional_profiles"("photoFileId");

-- CreateIndex
CREATE INDEX "professional_profiles_isListed_acceptingClients_idx" ON "professional_profiles"("isListed", "acceptingClients");

