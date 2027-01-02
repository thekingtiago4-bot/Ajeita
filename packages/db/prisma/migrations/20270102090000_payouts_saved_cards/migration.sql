-- AlterEnum
ALTER TYPE "OtpPurpose" ADD VALUE 'REAUTH';


-- AlterTable
ALTER TABLE "ledger_entries" ADD COLUMN     "payout_id" UUID;

-- AlterTable
ALTER TABLE "payouts" ADD COLUMN     "failure_code" TEXT,
ADD COLUMN     "idempotency_key" TEXT NOT NULL,
ADD COLUMN     "pix_key_masked" TEXT NOT NULL;

-- CreateTable
CREATE TABLE "saved_cards" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_card_id" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "last4" CHAR(4) NOT NULL,
    "exp_month" INTEGER NOT NULL,
    "exp_year" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payout_accounts" (
    "id" UUID NOT NULL,
    "professional_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_recipient_id" TEXT NOT NULL,
    "pix_key_type" TEXT NOT NULL,
    "pix_key_masked" TEXT NOT NULL,
    "holder_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payout_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_cards_user_id_idx" ON "saved_cards"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "saved_cards_user_id_provider_card_id_key" ON "saved_cards"("user_id", "provider_card_id");

-- CreateIndex
CREATE UNIQUE INDEX "payout_accounts_professional_id_key" ON "payout_accounts"("professional_id");

-- CreateIndex
CREATE UNIQUE INDEX "payouts_idempotency_key_key" ON "payouts"("idempotency_key");

-- AddForeignKey
ALTER TABLE "saved_cards" ADD CONSTRAINT "saved_cards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_accounts" ADD CONSTRAINT "payout_accounts_professional_id_fkey" FOREIGN KEY ("professional_id") REFERENCES "professional_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written guards (DEC-039)
ALTER TABLE "saved_cards" ADD CONSTRAINT "saved_cards_last4_chk" CHECK ("last4" ~ '^[0-9]{4}$');
ALTER TABLE "saved_cards" ADD CONSTRAINT "saved_cards_exp_chk" CHECK ("exp_month" BETWEEN 1 AND 12 AND "exp_year" BETWEEN 2024 AND 2099);
ALTER TABLE "payout_accounts" ADD CONSTRAINT "payout_accounts_type_chk" CHECK ("pix_key_type" IN ('CPF', 'PHONE', 'EMAIL', 'RANDOM'));
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_min_amount_chk" CHECK ("amount_cents" >= 2000);
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_paid_at_chk" CHECK (("status" = 'PAID') = ("paid_at" IS NOT NULL));
-- Lines on the PAYOUTS account always name their payout.
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_payout_id_fkey" FOREIGN KEY ("payout_id") REFERENCES "payouts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_payouts_account_chk" CHECK ("account" <> 'PAYOUTS' OR "payout_id" IS NOT NULL);
CREATE INDEX "ledger_entries_payout_id_idx" ON "ledger_entries"("payout_id");
