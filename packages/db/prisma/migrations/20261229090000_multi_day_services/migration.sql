-- CreateEnum
CREATE TYPE "StageStatus" AS ENUM ('PENDING_PAYMENT', 'PAID', 'IN_PROGRESS', 'AWAITING_CONFIRMATION', 'COMPLETED', 'DISPUTED', 'REFUNDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ChangeOrderStatus" AS ENUM ('PROPOSED', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "work_days" INTEGER;

-- AlterTable
ALTER TABLE "disputes" ADD COLUMN     "stage_id" UUID;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "stage_id" UUID;

-- AlterTable
ALTER TABLE "proposals" ADD COLUMN     "stages" JSONB,
ADD COLUMN     "work_days" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "booking_stages" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "days" INTEGER NOT NULL,
    "price_cents" INTEGER NOT NULL,
    "client_fee_cents" INTEGER NOT NULL,
    "commission_cents" INTEGER NOT NULL,
    "status" "StageStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "change_order_id" UUID,
    "paid_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "refunded_cents" INTEGER NOT NULL DEFAULT 0,
    "cancellation_fee_cents" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "booking_stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_sessions" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "check_in_at" TIMESTAMPTZ(3) NOT NULL,
    "check_out_at" TIMESTAMPTZ(3),

    CONSTRAINT "work_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "change_orders" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "delta_cents" INTEGER NOT NULL,
    "extra_days" INTEGER NOT NULL DEFAULT 0,
    "target_stage_id" UUID,
    "status" "ChangeOrderStatus" NOT NULL DEFAULT 'PROPOSED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered_at" TIMESTAMPTZ(3),

    CONSTRAINT "change_orders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "booking_stages_change_order_id_key" ON "booking_stages"("change_order_id");

-- CreateIndex
CREATE INDEX "booking_stages_status_delivered_at_idx" ON "booking_stages"("status", "delivered_at");

-- CreateIndex
CREATE UNIQUE INDEX "booking_stages_booking_id_seq_key" ON "booking_stages"("booking_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "work_sessions_booking_id_day_key" ON "work_sessions"("booking_id", "day");

-- CreateIndex
CREATE INDEX "change_orders_booking_id_status_idx" ON "change_orders"("booking_id", "status");

-- AddForeignKey
ALTER TABLE "booking_stages" ADD CONSTRAINT "booking_stages_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_stages" ADD CONSTRAINT "booking_stages_change_order_id_fkey" FOREIGN KEY ("change_order_id") REFERENCES "change_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_sessions" ADD CONSTRAINT "work_sessions_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_orders" ADD CONSTRAINT "change_orders_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_orders" ADD CONSTRAINT "change_orders_target_stage_id_fkey" FOREIGN KEY ("target_stage_id") REFERENCES "booking_stages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "booking_stages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "booking_stages"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Hand-written integrity checks (DEC-037)
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_work_days_range" CHECK ("work_days" BETWEEN 1 AND 60);
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_work_days_range" CHECK ("work_days" IS NULL OR "work_days" BETWEEN 1 AND 120);
ALTER TABLE "booking_stages" ADD CONSTRAINT "booking_stages_money" CHECK ("price_cents" >= 1000 AND "client_fee_cents" >= 0 AND "commission_cents" >= 0 AND "commission_cents" <= "price_cents");
ALTER TABLE "booking_stages" ADD CONSTRAINT "booking_stages_refund" CHECK ("refunded_cents" >= 0 AND "refunded_cents" <= "price_cents" + "client_fee_cents");
ALTER TABLE "booking_stages" ADD CONSTRAINT "booking_stages_days" CHECK ("days" BETWEEN 0 AND 60 AND "seq" >= 1);
ALTER TABLE "booking_stages" ADD CONSTRAINT "booking_stages_paid_has_date" CHECK ("status" IN ('PENDING_PAYMENT', 'CANCELLED') OR "paid_at" IS NOT NULL);
ALTER TABLE "work_sessions" ADD CONSTRAINT "work_sessions_order" CHECK ("check_out_at" IS NULL OR "check_out_at" >= "check_in_at");
ALTER TABLE "change_orders" ADD CONSTRAINT "change_orders_delta" CHECK ("delta_cents" <> 0 AND "extra_days" BETWEEN 0 AND 30);
ALTER TABLE "change_orders" ADD CONSTRAINT "change_orders_answered" CHECK (("status" = 'PROPOSED') = ("answered_at" IS NULL));
-- At most one change order waiting for the client per booking.
CREATE UNIQUE INDEX "change_orders_one_proposed" ON "change_orders" ("booking_id") WHERE "status" = 'PROPOSED';
