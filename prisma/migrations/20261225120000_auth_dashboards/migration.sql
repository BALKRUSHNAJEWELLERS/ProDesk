-- AlterEnum
ALTER TYPE "VerificationStatus" ADD VALUE 'UNDER_REVIEW';

-- AlterTable
ALTER TABLE "professional_profiles" ADD COLUMN     "registrationBody" TEXT,
ADD COLUMN     "registrationNumber" TEXT;

