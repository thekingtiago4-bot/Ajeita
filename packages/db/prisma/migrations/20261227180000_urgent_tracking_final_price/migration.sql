-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "final_price_at" TIMESTAMPTZ(3),
ADD COLUMN     "price_cap_cents" INTEGER,
ADD COLUMN     "price_change_cents" INTEGER,
ADD COLUMN     "price_change_reason" TEXT,
ADD COLUMN     "pro_location" geography(Point, 4326),
ADD COLUMN     "pro_location_at" TIMESTAMPTZ(3),
ADD COLUMN     "tracking_start_m" INTEGER;


-- A pending change is always above the cap; prices are positive cents.
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_price_change_chk"
  CHECK ("price_change_cents" IS NULL OR ("price_cap_cents" IS NOT NULL AND "price_change_cents" > "price_cap_cents"));
