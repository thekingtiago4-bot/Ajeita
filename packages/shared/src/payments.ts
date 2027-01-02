import { z } from 'zod';
import { isValidCpf, normalizeBrMobile } from './br.js';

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

/** Payout to the professional's Pix key: their balance goes out of the platform. */
export const payoutEntries = (cents: number): Posting[] => [
  ...line('PRO_RECEIVABLE', 'DEBIT', cents),
  ...line('PAYOUTS', 'CREDIT', cents),
];
/** The provider refused the payout: the money goes back to the professional's balance. */
export const payoutReversalEntries = (cents: number): Posting[] => [
  ...line('PAYOUTS', 'DEBIT', cents),
  ...line('PRO_RECEIVABLE', 'CREDIT', cents),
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
/** The app sends the expiry with a new card only when the client asks to save it. */
export const saveCardFields = {
  expMonth: z.number().int().min(1).max(12),
  expYear: z.number().int().min(2024).max(2099),
};
/** Pix, a new card token (optionally saved for next time) or a saved card (DEC-039). */
export const paymentMethodFields = {
  method: z.enum(['PIX', 'CARD']),
  cardToken: cardTokenSchema.optional(),
  savedCardId: z.uuid().optional(),
  saveCard: z.object(saveCardFields).optional(),
};
export const needsCardToken = (v: {
  method: 'PIX' | 'CARD';
  cardToken?: string | undefined;
  savedCardId?: string | undefined;
}) => v.method !== 'CARD' || !!v.cardToken || !!v.savedCardId;
export const CARD_TOKEN_REQUIRED = { message: 'Informe o cartão.', path: ['cardToken'] };
export const saveCardSchema = z.object({ cardToken: cardTokenSchema, ...saveCardFields });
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

// ───────────────────────── Sprint 8 part 2: saved cards, Pix key, payouts (DEC-039) ─────────────────────────

/** Card saved with the provider: we keep only its reusable reference, brand, last 4 and expiry. */
export interface SavedCardDto {
  id: string;
  brand: CardBrand;
  last4: string;
  expMonth: number;
  expYear: number;
  createdAt: string;
}

export const PIX_KEY_TYPES = ['CPF', 'PHONE', 'EMAIL', 'RANDOM'] as const;
export type PixKeyType = (typeof PIX_KEY_TYPES)[number];
export const PIX_KEY_LABEL: Record<PixKeyType, string> = {
  CPF: 'CPF',
  PHONE: 'Celular',
  EMAIL: 'E-mail',
  RANDOM: 'Chave aleatória',
};

/** Normalizes a Pix key of the given type, or returns null when it is not valid. */
export function normalizePixKey(type: PixKeyType, raw: string): string | null {
  const v = raw.trim();
  switch (type) {
    case 'CPF': {
      const d = v.replace(/\D/g, '');
      return isValidCpf(d) ? d : null;
    }
    case 'PHONE':
      return normalizeBrMobile(v);
    case 'EMAIL':
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 77 ? v.toLowerCase() : null;
    case 'RANDOM':
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
        ? v.toLowerCase()
        : null;
  }
}

/** What we show (and store) of a Pix key: enough to recognise it, never the whole key. */
export function maskPixKey(type: PixKeyType, key: string): string {
  switch (type) {
    case 'CPF':
      return `***.${key.slice(3, 6)}.${key.slice(6, 9)}-**`;
    case 'PHONE':
      return `(${key.slice(3, 5)}) *****-${key.slice(-4)}`;
    case 'EMAIL': {
      const [user = '', domain = ''] = key.split('@');
      return `${user.slice(0, 2)}***@${domain}`;
    }
    case 'RANDOM':
      return `${key.slice(0, 4)}…${key.slice(-4)}`;
  }
}

export const payoutAccountSchema = z
  .object({
    pixKeyType: z.enum(PIX_KEY_TYPES),
    pixKey: z.string().min(3).max(80),
    holderName: z.string().trim().min(3).max(80),
  })
  .refine((v) => normalizePixKey(v.pixKeyType, v.pixKey) !== null, {
    message: 'Chave Pix inválida para o tipo escolhido.',
    path: ['pixKey'],
  });
export type PayoutAccountInput = z.infer<typeof payoutAccountSchema>;

export interface PayoutAccountDto {
  pixKeyType: PixKeyType;
  pixKeyMasked: string;
  holderName: string;
  updatedAt: string;
}

/** Released money becomes withdrawable two days later (MONETIZATION §3); minimum withdrawal R$ 20. */
export const PAYOUT_HOLD_MS = 2 * 86_400_000;
export const PAYOUT_MIN_CENTS = 2000;

export const payoutRequestSchema = z.object({
  amountCents: z.number().int().positive().optional(),
});

/** Professional balance from PRO_RECEIVABLE lines: credits age D+2 before they can be withdrawn. */
export function proBalance(
  lines: ReadonlyArray<{
    direction: 'DEBIT' | 'CREDIT';
    amountCents: number;
    createdAt: Date;
    /** Set on payout lines: a failed payout credited back is available at once. */
    payoutId?: string | null;
  }>,
  now: Date,
): {
  totalCents: number;
  availableCents: number;
  pendingCents: number;
  nextReleaseAt: Date | null;
} {
  let credits = 0;
  let matured = 0;
  let debits = 0;
  let next: number | null = null;
  for (const l of lines) {
    if (l.direction === 'DEBIT') {
      debits += l.amountCents;
      continue;
    }
    credits += l.amountCents;
    const at = l.payoutId ? l.createdAt.getTime() : l.createdAt.getTime() + PAYOUT_HOLD_MS;
    if (at <= now.getTime()) matured += l.amountCents;
    else next = next === null ? at : Math.min(next, at);
  }
  const total = credits - debits;
  const available = Math.max(0, Math.min(total, matured - debits));
  return {
    totalCents: total,
    availableCents: available,
    pendingCents: total - available,
    nextReleaseAt: next === null ? null : new Date(next),
  };
}

export type PayoutStatus = 'PROCESSING' | 'PAID' | 'FAILED';
export interface PayoutDto {
  id: string;
  amountCents: number;
  status: PayoutStatus;
  pixKeyMasked: string;
  createdAt: string;
  paidAt: string | null;
}

export interface EarningsEntryDto {
  id: string;
  kind: 'RELEASE' | 'CANCELLATION_FEE' | 'PAYOUT' | 'PAYOUT_REVERSED';
  amountCents: number;
  title: string;
  bookingId: string | null;
  at: string;
  availableAt: string | null;
}

export interface EarningsDto {
  availableCents: number;
  pendingCents: number;
  /** Paid by clients, still held until they confirm (the professional's net share). */
  inEscrowCents: number;
  paidOutCents: number;
  nextReleaseAt: string | null;
  minPayoutCents: number;
  payoutAccount: PayoutAccountDto | null;
  entries: EarningsEntryDto[];
  payouts: PayoutDto[];
  sandbox: boolean;
}
