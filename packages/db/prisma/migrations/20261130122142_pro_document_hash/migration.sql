-- AlterTable
ALTER TABLE "professional_profiles" ADD COLUMN     "document_hash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "professional_profiles_document_hash_key" ON "professional_profiles"("document_hash");

