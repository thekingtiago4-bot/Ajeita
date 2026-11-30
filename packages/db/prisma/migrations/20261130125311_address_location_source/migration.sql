-- CreateEnum
CREATE TYPE "LocationSource" AS ENUM ('GPS', 'CITY');

-- AlterTable
ALTER TABLE "addresses" ADD COLUMN     "location_source" "LocationSource";


-- Existing points came from the device (GPS) in Sprint 3.
UPDATE "addresses" SET "location_source" = 'GPS' WHERE "location" IS NOT NULL;
