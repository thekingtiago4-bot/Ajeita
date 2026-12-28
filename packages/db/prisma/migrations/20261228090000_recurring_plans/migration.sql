-- CreateEnum
CREATE TYPE "RecurringFrequency" AS ENUM ('WEEKLY', 'BIWEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "RecurringPlanStatus" AS ENUM ('ACTIVE', 'PAUSED', 'CANCELLED');

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "recurring_plan_id" UUID;

-- CreateTable
CREATE TABLE "recurring_plans" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "professional_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "address_id" UUID NOT NULL,
    "package_id" UUID,
    "source_booking_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "frequency" "RecurringFrequency" NOT NULL,
    "anchor_at" TIMESTAMPTZ(3) NOT NULL,
    "duration_min" INTEGER NOT NULL,
    "price_cents" INTEGER NOT NULL,
    "status" "RecurringPlanStatus" NOT NULL DEFAULT 'ACTIVE',
    "ended_by" "CancelActor",
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recurring_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_skips" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "start" TIMESTAMPTZ(3) NOT NULL,
    "by" "CancelActor" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recurring_skips_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "recurring_plans_source_booking_id_key" ON "recurring_plans"("source_booking_id");

-- CreateIndex
CREATE INDEX "recurring_plans_client_id_status_idx" ON "recurring_plans"("client_id", "status");

-- CreateIndex
CREATE INDEX "recurring_plans_professional_id_status_idx" ON "recurring_plans"("professional_id", "status");

-- CreateIndex
CREATE INDEX "recurring_plans_status_idx" ON "recurring_plans"("status");

-- CreateIndex
CREATE UNIQUE INDEX "recurring_skips_plan_id_start_key" ON "recurring_skips"("plan_id", "start");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_recurring_plan_id_scheduled_start_key" ON "bookings"("recurring_plan_id", "scheduled_start");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_recurring_plan_id_fkey" FOREIGN KEY ("recurring_plan_id") REFERENCES "recurring_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_plans" ADD CONSTRAINT "recurring_plans_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_plans" ADD CONSTRAINT "recurring_plans_professional_id_fkey" FOREIGN KEY ("professional_id") REFERENCES "professional_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_plans" ADD CONSTRAINT "recurring_plans_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "service_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_plans" ADD CONSTRAINT "recurring_plans_address_id_fkey" FOREIGN KEY ("address_id") REFERENCES "addresses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_plans" ADD CONSTRAINT "recurring_plans_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "service_packages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_plans" ADD CONSTRAINT "recurring_plans_source_booking_id_fkey" FOREIGN KEY ("source_booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_skips" ADD CONSTRAINT "recurring_skips_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "recurring_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written integrity checks (DEC-036).
ALTER TABLE "recurring_plans" ADD CONSTRAINT "recurring_plans_price_chk" CHECK (price_cents > 0);
ALTER TABLE "recurring_plans" ADD CONSTRAINT "recurring_plans_duration_chk" CHECK (duration_min BETWEEN 15 AND 1440);
ALTER TABLE "recurring_plans" ADD CONSTRAINT "recurring_plans_ended_chk" CHECK ((status = 'CANCELLED') = (ended_at IS NOT NULL));
