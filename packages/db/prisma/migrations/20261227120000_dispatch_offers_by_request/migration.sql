-- Offers were never written before Sprint 6B (urgent dispatch); they now belong to the request (DEC-034).
DELETE FROM "dispatch_offers";

-- DropForeignKey
ALTER TABLE "dispatch_offers" DROP CONSTRAINT "dispatch_offers_booking_id_fkey";

-- DropIndex
DROP INDEX "dispatch_offers_booking_id_professional_id_key";

-- AlterTable
ALTER TABLE "dispatch_offers" DROP COLUMN "booking_id",
ADD COLUMN     "request_id" UUID NOT NULL;

-- CreateIndex
CREATE INDEX "dispatch_offers_professional_id_response_idx" ON "dispatch_offers"("professional_id", "response");

-- CreateIndex
CREATE UNIQUE INDEX "dispatch_offers_request_id_professional_id_key" ON "dispatch_offers"("request_id", "professional_id");

-- AddForeignKey
ALTER TABLE "dispatch_offers" ADD CONSTRAINT "dispatch_offers_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "service_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

