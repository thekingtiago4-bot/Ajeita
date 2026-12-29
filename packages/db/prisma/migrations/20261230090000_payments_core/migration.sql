-- Sprint 8 part 1 (DEC-038): money core with a simulated provider.

-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'EXPIRED';

-- AlterTable
ALTER TABLE "booking_stages" ADD COLUMN     "settled_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "delivered_at" TIMESTAMPTZ(3),
ADD COLUMN     "settled_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "ledger_entries" ADD COLUMN     "payment_id" UUID,
ADD COLUMN     "stage_id" UUID;

-- AlterTable: one payment can fund several stages (one Pix code for "pay all").
ALTER TABLE "payments" ADD COLUMN     "captured_at" TIMESTAMPTZ(3),
ADD COLUMN     "card_brand" TEXT,
ADD COLUMN     "card_last4" TEXT,
ADD COLUMN     "failure_code" TEXT,
ADD COLUMN     "pix_copy_paste" TEXT,
ADD COLUMN     "pix_expires_at" TIMESTAMPTZ(3),
ADD COLUMN     "purpose" TEXT NOT NULL DEFAULT 'BOOKING',
ADD COLUMN     "stage_ids" UUID[] DEFAULT ARRAY[]::UUID[];

UPDATE "payments" SET "stage_ids" = ARRAY["stage_id"] WHERE "stage_id" IS NOT NULL;
UPDATE "payments" SET "captured_at" = "created_at" WHERE "status" IN ('CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED');
UPDATE "payments" SET "purpose" = 'ADJUSTMENT' WHERE "idempotency_key" LIKE '%:adjust';

-- DropForeignKey / column
ALTER TABLE "payments" DROP CONSTRAINT "payments_stage_id_fkey";
ALTER TABLE "payments" DROP COLUMN "stage_id";

-- CreateIndex
CREATE INDEX "payments_status_pix_expires_at_idx" ON "payments"("status", "pix_expires_at");
CREATE INDEX "payments_stage_ids_idx" ON "payments" USING GIN ("stage_ids");
CREATE INDEX "ledger_entries_stage_id_idx" ON "ledger_entries"("stage_id");

-- Hand-written integrity rules
ALTER TABLE "payments" ADD CONSTRAINT "payments_purpose_chk" CHECK ("purpose" IN ('BOOKING', 'ADJUSTMENT'));
ALTER TABLE "payments" ADD CONSTRAINT "payments_card_last4_chk"
  CHECK ("card_last4" IS NULL OR "card_last4" ~ '^[0-9]{4}$');
-- Card data is never stored: only brand + last 4, and only on card payments.
ALTER TABLE "payments" ADD CONSTRAINT "payments_card_fields_chk"
  CHECK ("method" = 'CARD' OR ("card_brand" IS NULL AND "card_last4" IS NULL));
ALTER TABLE "payments" ADD CONSTRAINT "payments_pix_fields_chk"
  CHECK ("method" = 'PIX' OR ("pix_copy_paste" IS NULL AND "pix_expires_at" IS NULL));
ALTER TABLE "payments" ADD CONSTRAINT "payments_captured_at_chk"
  CHECK (("status" IN ('CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED')) = ("captured_at" IS NOT NULL));
ALTER TABLE "payments" ADD CONSTRAINT "payments_refund_needs_capture_chk"
  CHECK ("refunded_cents" = 0 OR "status" IN ('PARTIALLY_REFUNDED', 'REFUNDED'));
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_settled_after_delivery_chk"
  CHECK ("settled_at" IS NULL OR "status" IN ('COMPLETED', 'CANCELLED'));

-- Ledger: every transaction nets to zero, checked at commit (all lines of a posting go in one tx).
CREATE FUNCTION ledger_check_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount_cents ELSE -amount_cents END), 0)
        FROM ledger_entries WHERE transaction_id = NEW.transaction_id) <> 0 THEN
    RAISE EXCEPTION 'ledger transaction % does not net to zero', NEW.transaction_id
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ledger_entries_balanced AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_check_balanced();

-- Ledger is append-only: corrections are new transactions (references may be nulled by FKs).
CREATE FUNCTION ledger_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR NEW.transaction_id <> OLD.transaction_id OR NEW.account <> OLD.account
     OR NEW.direction <> OLD.direction OR NEW.amount_cents <> OLD.amount_cents THEN
    RAISE EXCEPTION 'ledger_entries is append-only' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ledger_entries_append_only BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

-- Backfill: sandbox captures made before this migration go into escrow, so later settlements balance.
INSERT INTO ledger_entries (id, transaction_id, booking_id, payment_id, account, direction, amount_cents, memo, created_at)
SELECT gen_random_uuid(), t.tx, p.booking_id, p.id, x.account::"LedgerAccount", x.direction::"LedgerDirection", x.cents, 'capture (backfill)', p.captured_at
FROM payments p
CROSS JOIN LATERAL (SELECT gen_random_uuid() AS tx) t
CROSS JOIN LATERAL (VALUES ('CLIENT_PAYABLE', 'DEBIT', p.amount_cents), ('ESCROW', 'CREDIT', p.amount_cents)) AS x(account, direction, cents)
WHERE p.captured_at IS NOT NULL;
INSERT INTO ledger_entries (id, transaction_id, booking_id, payment_id, account, direction, amount_cents, memo, created_at)
SELECT gen_random_uuid(), t.tx, p.booking_id, p.id, x.account::"LedgerAccount", x.direction::"LedgerDirection", x.cents, 'refund (backfill)', p.updated_at
FROM payments p
CROSS JOIN LATERAL (SELECT gen_random_uuid() AS tx) t
CROSS JOIN LATERAL (VALUES ('ESCROW', 'DEBIT', p.refunded_cents), ('REFUNDS', 'CREDIT', p.refunded_cents)) AS x(account, direction, cents)
WHERE p.refunded_cents > 0;
