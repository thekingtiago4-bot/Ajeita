import { describe, expect, it } from 'vitest';
import {
  captureEntries,
  creditBalance,
  fakeCardOutcome,
  fakeTokenizeCard,
  luhnValid,
  netCents,
  paymentMethodSchema,
  payStagesSchema,
  type Posting,
  refundEntries,
  settleCancelled,
  settleCompleted,
  settlementEntries,
} from '../src/index.js';
import { calculatePrice } from '../src/pricing.js';

const now = new Date('2026-12-29T12:00:00Z');

describe('ledger postings', () => {
  it('a completed R$ 180 job: escrow ends at zero; pro gets 153, platform 36', () => {
    const p = calculatePrice(18000);
    const all: Posting[] = [];
    const cap = captureEntries(p.totalCents);
    const settle = settlementEntries(
      settleCompleted({
        heldCents: p.totalCents,
        serviceCents: p.serviceCents,
        clientFeeCents: p.clientFeeCents,
        commissionCents: p.commissionCents,
      }),
    );
    for (const tx of [cap, settle]) {
      expect(netCents(tx)).toBe(0);
      all.push(...tx);
    }
    expect(creditBalance(all, 'ESCROW')).toBe(0);
    expect(creditBalance(all, 'PRO_RECEIVABLE')).toBe(15300);
    expect(creditBalance(all, 'PLATFORM_REVENUE')).toBe(p.commissionCents + p.clientFeeCents);
    expect(creditBalance(all, 'REFUNDS')).toBe(0);
  });

  it('a lower final price: the difference goes back to the client on completion', () => {
    const s = settleCompleted({
      heldCents: 20000,
      serviceCents: 15000,
      clientFeeCents: 750,
      commissionCents: 2250,
    });
    expect(s).toEqual({ proCents: 12750, platformCents: 3000, refundCents: 4250 });
    expect(() =>
      settleCompleted({
        heldCents: 100,
        serviceCents: 15000,
        clientFeeCents: 750,
        commissionCents: 2250,
      }),
    ).toThrow();
  });

  it('cancellation: fee goes to the professional in full, the rest (client fee included) is refunded', () => {
    expect(settleCancelled(18900, 3600)).toEqual({
      proCents: 3600,
      platformCents: 0,
      refundCents: 15300,
    });
    expect(settleCancelled(18900, 0)).toEqual({
      proCents: 0,
      platformCents: 0,
      refundCents: 18900,
    });
    expect(settleCancelled(1000, 5000).proCents).toBe(1000); // never more than what is held
    const tx = [...captureEntries(18900), ...settlementEntries(settleCancelled(18900, 3600))];
    expect(netCents(tx)).toBe(0);
    expect(creditBalance(tx, 'ESCROW')).toBe(0);
  });

  it('omits zero lines and keeps refunds balanced', () => {
    expect(captureEntries(0)).toEqual([]);
    expect(netCents(refundEntries(500))).toBe(0);
    expect(settlementEntries({ proCents: 0, platformCents: 0, refundCents: 0 })).toEqual([]);
  });
});

describe('sandbox card tokenizer', () => {
  it('accepts only valid test cards and never returns the full number', () => {
    const ok = fakeTokenizeCard(
      { number: '4242 4242 4242 4242', expMonth: 12, expYear: 30, cvc: '123' },
      now,
    );
    expect(ok).toEqual({
      ok: true,
      token: 'tok_test_visa_4242_approved',
      brand: 'visa',
      last4: '4242',
    });
    expect(JSON.stringify(ok)).not.toContain('42424242');
    expect(fakeCardOutcome('tok_test_visa_4242_approved')?.outcome).toBe('approved');
    expect(fakeCardOutcome('tok_test_visa_0002_declined')?.outcome).toBe('declined');
    expect(fakeCardOutcome('tok_live_xyz')).toBeNull();
  });

  it('refuses real-looking numbers, bad Luhn, expired cards and bad CVC', () => {
    const t = (number: string, expMonth = 12, expYear = 2030, cvc = '123') =>
      fakeTokenizeCard({ number, expMonth, expYear, cvc }, now);
    expect(luhnValid('4111111111111111')).toBe(true);
    expect(t('4111 1111 1111 1111')).toMatchObject({ ok: false, code: 'NOT_A_TEST_CARD' });
    expect(t('4242 4242 4242 4241')).toMatchObject({ ok: false, code: 'INVALID_NUMBER' });
    expect(t('4242424242424242', 11, 2026)).toMatchObject({ ok: false, code: 'EXPIRED' });
    expect(t('4242424242424242', 12, 2026).ok).toBe(true); // valid through December
    expect(t('4242424242424242', 13, 2030)).toMatchObject({ ok: false, code: 'EXPIRED' });
    expect(t('4242424242424242', 12, 2030, '12')).toMatchObject({ ok: false, code: 'INVALID_CVC' });
  });

  it('card payments require a token; Pix does not', () => {
    expect(paymentMethodSchema.safeParse({ method: 'PIX' }).success).toBe(true);
    expect(paymentMethodSchema.safeParse({ method: 'CARD' }).success).toBe(false);
    expect(
      paymentMethodSchema.safeParse({ method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
        .success,
    ).toBe(true);
    expect(
      paymentMethodSchema.safeParse({ method: 'CARD', cardToken: '4242424242424242' }).success,
    ).toBe(false);
    expect(payStagesSchema.safeParse({ method: 'CARD' }).success).toBe(false);
  });
});
