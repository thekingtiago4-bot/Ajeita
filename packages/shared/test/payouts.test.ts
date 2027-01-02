import { describe, expect, it } from 'vitest';
import {
  maskPixKey,
  normalizePixKey,
  PAYOUT_HOLD_MS,
  paymentMethodSchema,
  payoutAccountSchema,
  proBalance,
} from '../src/index.js';

const now = new Date('2027-01-10T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);

describe('proBalance (D+2)', () => {
  it('credits become available two days after release; payouts come off the available part', () => {
    const b = proBalance(
      [
        { direction: 'CREDIT', amountCents: 15300, createdAt: ago(PAYOUT_HOLD_MS + 1) },
        { direction: 'CREDIT', amountCents: 8000, createdAt: ago(3_600_000) },
        { direction: 'DEBIT', amountCents: 5000, createdAt: ago(1000) },
      ],
      now,
    );
    expect(b).toEqual({
      totalCents: 18300,
      availableCents: 10300,
      pendingCents: 8000,
      nextReleaseAt: new Date(ago(3_600_000).getTime() + PAYOUT_HOLD_MS),
    });
  });
  it('a failed payout credited back is available again at once', () => {
    const b = proBalance(
      [
        { direction: 'CREDIT', amountCents: 5000, createdAt: ago(PAYOUT_HOLD_MS + 1) },
        { direction: 'DEBIT', amountCents: 5000, createdAt: ago(2000), payoutId: 'p1' },
        { direction: 'CREDIT', amountCents: 5000, createdAt: ago(1000), payoutId: 'p1' },
      ],
      now,
    );
    expect(b.availableCents).toBe(5000);
    expect(b.pendingCents).toBe(0);
  });
  it('empty ledger → zero', () => {
    const b = proBalance([], now);
    expect(b).toEqual({ totalCents: 0, availableCents: 0, pendingCents: 0, nextReleaseAt: null });
  });
});

describe('Pix key', () => {
  it('validates and normalizes each type', () => {
    expect(normalizePixKey('CPF', '529.982.247-25')).toBe('52998224725');
    expect(normalizePixKey('CPF', '111.111.111-11')).toBeNull();
    expect(normalizePixKey('PHONE', '(11) 98765-4321')).toBe('+5511987654321');
    expect(normalizePixKey('EMAIL', ' Ana@Exemplo.com ')).toBe('ana@exemplo.com');
    expect(normalizePixKey('EMAIL', 'ana@')).toBeNull();
    expect(normalizePixKey('RANDOM', '123e4567-e89b-12d3-a456-426614174000')).not.toBeNull();
  });
  it('masks keys so the full key is never shown or stored', () => {
    expect(maskPixKey('CPF', '52998224725')).toBe('***.982.247-**');
    expect(maskPixKey('PHONE', '+5511987654321')).toBe('(11) *****-4321');
    expect(maskPixKey('EMAIL', 'ana.souza@exemplo.com')).toBe('an***@exemplo.com');
    expect(maskPixKey('RANDOM', '123e4567-e89b-12d3-a456-426614174000')).toBe('123e…4000');
  });
  it('schema refuses a key that does not match its type', () => {
    expect(
      payoutAccountSchema.safeParse({
        pixKeyType: 'CPF',
        pixKey: 'ana@x.com',
        holderName: 'Ana Souza',
      }).success,
    ).toBe(false);
    expect(
      payoutAccountSchema.safeParse({
        pixKeyType: 'EMAIL',
        pixKey: 'ana@x.com',
        holderName: 'Ana Souza',
      }).success,
    ).toBe(true);
  });
});

describe('payment input with saved cards', () => {
  it('card needs a new token or a saved card', () => {
    expect(paymentMethodSchema.safeParse({ method: 'CARD' }).success).toBe(false);
    expect(
      paymentMethodSchema.safeParse({
        method: 'CARD',
        savedCardId: '123e4567-e89b-42d3-a456-426614174000',
      }).success,
    ).toBe(true);
    expect(
      paymentMethodSchema.safeParse({
        method: 'CARD',
        cardToken: 'tok_test_visa_4242_approved',
        saveCard: { expMonth: 12, expYear: 2030 },
      }).success,
    ).toBe(true);
  });
});
