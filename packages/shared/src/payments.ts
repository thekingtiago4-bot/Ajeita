import { z } from 'zod';

/**
 * Money core (Sprint 8, DEC-038). Pure rules shared by the API, the app and the demo:
 * double-entry postings, how a held payment settles (release to the professional and the
 * platform, refund to the client) and the sandbox card tokenizer (test numbers only — a real
 * card number never reaches our servers, DEC-032).
 */

export const LEDGER_ACCOUNTS = [
  'CLIENT_PAYABLE',
  'ESCROW',
  'PRO_RECEIVABLE',
  'PLATFORM_REVENUE',
  'REFUNDS',
  'PAYOUTS',
] as const;
export type LedgerAccount = (typeof LEDGER_ACCOUNTS)[number];

export interface Posting {
  account: LedgerAccount;
  direction: 'DEBIT' | 'CREDIT';
  amountCents: number;
}

/** Pix charges stay open for 30 minutes; after that a new QR code is needed. */
export const PIX_EXPIRY_MS = 30 * 60 * 1000;
/** One-visit bookings: no answer 48 h after the professional finishes → released (PRODUCT §4). */
export const BOOKING_AUTO_RELEASE_MS = 48 * 3600 * 1000;

const line = (account: LedgerAccount, direction: Posting['direction'], cents: number): Posting[] =>
  cents > 0 ? [{ account, direction, amountCents: cents }] : [];

/** Money received from the client goes to escrow (held). */
export const captureEntries = (cents: number): Posting[] => [
  ...line('CLIENT_PAYABLE', 'DEBIT', cents),
  ...line('ESCROW', 'CREDIT', cents),
];

/** Held money going back to the client. */
export const refundEntries = (cents: number): Posting[] => [
  ...line('ESCROW', 'DEBIT', cents),
  ...line('REFUNDS', 'CREDIT', cents),
];

/** Held money released: the professional's share and the platform's (commission + client fee). */
export const releaseEntries = (proCents: number, platformCents: number): Posting[] => [
  ...line('ESCROW', 'DEBIT', proCents + platformCents),
  ...line('PRO_RECEIVABLE', 'CREDIT', proCents),
  ...line('PLATFORM_REVENUE', 'CREDIT', platformCents),
];

/** Signed sum (debits − credits); every transaction must be 0. */
export const netCents = (entries: readonly Posting[]): number =>
  entries.reduce((a, e) => a + (e.direction === 'DEBIT' ? e.amountCents : -e.amountCents), 0);

/** Credit balance of one account (credits − debits). */
export const creditBalance = (entries: readonly Posting[], account: LedgerAccount): number =>
  entries
    .filter((e) => e.account === account)
    .reduce((a, e) => a + (e.direction === 'CREDIT' ? e.amountCents : -e.amountCents), 0);

export interface SettlementInput {
  /** What is still held for this booking or stage (captured − already refunded). */
  heldCents: number;
  serviceCents: number;
  clientFeeCents: number;
  commissionCents: number;
}
export interface Settlement {
  proCents: number;
  platformCents: number;
  refundCents: number;
}

/**
 * Completed: the professional gets service − commission, the platform commission + client fee;
 * anything held above that (e.g. a lower final price) goes back to the client.
 */
export function settleCompleted(i: SettlementInput): Settlement {
  const due = i.serviceCents + i.clientFeeCents;
  if (i.heldCents < due) throw new Error('settleCompleted: held amount below the price');
  return {
    proCents: i.serviceCents - i.commissionCents,
    platformCents: i.commissionCents + i.clientFeeCents,
    refundCents: i.heldCents - due,
  };
}

/**
 * Cancelled: the cancellation fee goes to the professional in full (PRODUCT §4.8 — "repassada
 * ao profissional"); everything else held goes back to the client, client fee included.
 */
export function settleCancelled(heldCents: number, feeCents: number): Settlement {
  const fee = Math.max(0, Math.min(feeCents, heldCents));
  return { proCents: fee, platformCents: 0, refundCents: heldCents - fee };
}

export const settlementEntries = (s: Settlement): Posting[] => [
  ...releaseEntries(s.proCents, s.platformCents),
  ...refundEntries(s.refundCents),
];

// ───── Sandbox card tokenizer (runs in the app; the real provider SDK replaces it) ─────

export type CardBrand = 'visa' | 'mastercard' | 'elo';
type CardOutcome = 'approved' | 'declined' | 'insufficient';

/** Test numbers accepted by the sandbox. Any other number is refused before leaving the device. */
export const TEST_CARDS: Record<string, { brand: CardBrand; outcome: CardOutcome }> = {
  '4242424242424242': { brand: 'visa', outcome: 'approved' },
  '5555555555554444': { brand: 'mastercard', outcome: 'approved' },
  '6362970000457013': { brand: 'elo', outcome: 'approved' },
  '4000000000000002': { brand: 'visa', outcome: 'declined' },
  '4000000000009995': { brand: 'visa', outcome: 'insufficient' },
};

export function luhnValid(digits: string): boolean {
  if (!/^\d{12,19}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

export type TokenizeError = 'INVALID_NUMBER' | 'NOT_A_TEST_CARD' | 'EXPIRED' | 'INVALID_CVC';
export type TokenizeResult =
  | { ok: true; token: string; brand: CardBrand; last4: string }
  | { ok: false; code: TokenizeError; message: string };

const TOKENIZE_MESSAGES: Record<TokenizeError, string> = {
  INVALID_NUMBER: 'Confira o número do cartão.',
  NOT_A_TEST_CARD: 'Ambiente de testes: use um cartão de teste (ex.: 4242 4242 4242 4242).',
  EXPIRED: 'Cartão vencido. Confira a validade.',
  INVALID_CVC: 'O código de segurança tem 3 ou 4 números.',
};

export function fakeTokenizeCard(
  input: { number: string; expMonth: number; expYear: number; cvc: string },
  now: Date,
): TokenizeResult {
  const fail = (code: TokenizeError): TokenizeResult => ({
    ok: false,
    code,
    message: TOKENIZE_MESSAGES[code],
  });
  const digits = input.number.replace(/\D/g, '');
  if (!luhnValid(digits)) return fail('INVALID_NUMBER');
  const card = TEST_CARDS[digits];
  if (!card) return fail('NOT_A_TEST_CARD');
  const year = input.expYear < 100 ? 2000 + input.expYear : input.expYear;
  if (!(input.expMonth >= 1 && input.expMonth <= 12)) return fail('EXPIRED');
  // Valid through the last day of the expiry month.
  if (Date.UTC(year, input.expMonth, 1) <= now.getTime()) return fail('EXPIRED');
  if (!/^\d{3,4}$/.test(input.cvc)) return fail('INVALID_CVC');
  const last4 = digits.slice(-4);
  return {
    ok: true,
    token: `tok_test_${card.brand}_${last4}_${card.outcome}`,
    brand: card.brand,
    last4,
  };
}

/** What the sandbox provider does with a test token. */
export function fakeCardOutcome(
  token: string,
): { brand: CardBrand; last4: string; outcome: CardOutcome } | null {
  const m = /^tok_test_(visa|mastercard|elo)_(\d{4})_(approved|declined|insufficient)$/.exec(token);
  return m ? { brand: m[1] as CardBrand, last4: m[2]!, outcome: m[3] as CardOutcome } : null;
}

export const CARD_BRAND_LABEL: Record<CardBrand, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  elo: 'Elo',
};

// ───── API contracts ─────

export const cardTokenSchema = z
  .string()
  .regex(/^tok_[A-Za-z0-9_]{4,120}$/, 'Cartão inválido. Digite os dados novamente.');

/** Card payments carry the provider token; Pix needs nothing (a QR code is created). */
export const paymentMethodFields = {
  method: z.enum(['PIX', 'CARD']),
  cardToken: cardTokenSchema.optional(),
};
export const needsCardToken = (v: { method: 'PIX' | 'CARD'; cardToken?: string | undefined }) =>
  v.method !== 'CARD' || !!v.cardToken;
export const CARD_TOKEN_REQUIRED = { message: 'Informe o cartão.', path: ['cardToken'] };
export const paymentMethodSchema = z
  .object(paymentMethodFields)
  .refine(needsCardToken, CARD_TOKEN_REQUIRED);
export type PaymentMethodInput = z.infer<typeof paymentMethodSchema>;

export const PAYMENT_FAILURES = {
  CARD_DECLINED: 'O banco recusou o cartão. Tente outro cartão ou pague com Pix.',
  INSUFFICIENT_FUNDS: 'Saldo ou limite insuficiente. Tente outro cartão ou pague com Pix.',
  PIX_EXPIRED: 'O código Pix venceu. Gere um novo para pagar.',
} as const;
export type PaymentFailureCode = keyof typeof PAYMENT_FAILURES;

export type PaymentStatusDto =
  'PENDING' | 'CAPTURED' | 'PARTIALLY_REFUNDED' | 'REFUNDED' | 'FAILED' | 'EXPIRED';

export interface PaymentDto {
  id: string;
  method: 'PIX' | 'CARD';
  status: PaymentStatusDto;
  amountCents: number;
  refundedCents: number;
  /** Open Pix charge: copy-and-paste code and its deadline. */
  pix: { copyPaste: string; expiresAt: string } | null;
  card: { brand: CardBrand; last4: string } | null;
  /** True while payments run against the simulated provider (DEC-028/038). */
  sandbox: boolean;
  createdAt: string;
}

/** Webhook body sent by the provider (the fake one signs it the same way a real one would). */
export const paymentWebhookSchema = z.object({
  id: z.string().min(1).max(120),
  type: z.enum(['payment.captured', 'payment.failed', 'payment.expired']),
  createdAt: z.string(),
  data: z.object({
    providerPaymentId: z.string().min(1).max(120),
    amountCents: z.number().int().positive(),
    failure: z.enum(['CARD_DECLINED', 'INSUFFICIENT_FUNDS', 'PIX_EXPIRED']).optional(),
  }),
});
export type PaymentWebhook = z.infer<typeof paymentWebhookSchema>;
