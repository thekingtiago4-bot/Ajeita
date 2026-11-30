import { describe, expect, it } from 'vitest';
import {
  applyBps,
  calculatePrice,
  DEFAULT_FEE_POLICY,
  estimateUrgentPrice,
  formatBRL,
  formatBRLRange,
} from '../src/index.js';

describe('money', () => {
  it('applies basis points with half-up rounding', () => {
    expect(applyBps(18000, 1500)).toBe(2700);
    expect(applyBps(1, 5000)).toBe(1); // 0.5 → 1
    expect(applyBps(3, 1500)).toBe(0); // 0.45 → 0
  });
  it('rejects floats and negatives', () => {
    expect(() => applyBps(10.5, 100)).toThrow(RangeError);
    expect(() => applyBps(-1, 100)).toThrow(RangeError);
    expect(() => applyBps(100, 10_001)).toThrow(RangeError);
  });
  it('formats BRL', () => {
    expect(formatBRL(18000)).toBe('R$ 180');
    expect(formatBRL(18990)).toBe('R$ 189,90');
    expect(formatBRL(123456789)).toBe('R$ 1.234.567,89');
    expect(formatBRLRange(12000, 16000)).toBe('R$ 120–160');
  });
});

describe('calculatePrice', () => {
  it('matches the MONETIZATION.md example (faxina R$ 180)', () => {
    expect(calculatePrice(18000)).toEqual({
      serviceCents: 18000,
      clientFeeCents: 900,
      totalCents: 18900,
      commissionCents: 2700,
      professionalNetCents: 15300,
      platformRevenueCents: 3600,
    });
  });
  it('applies client fee floor and ceiling', () => {
    expect(calculatePrice(2000).clientFeeCents).toBe(299);
    expect(calculatePrice(1_000_000).clientFeeCents).toBe(1990);
  });
  it('gives Pro plan members a 3 p.p. commission discount', () => {
    expect(calculatePrice(10000, DEFAULT_FEE_POLICY, { proPlan: true }).commissionCents).toBe(1200);
  });
  it('always balances: total = net + platform revenue', () => {
    for (let c = 0; c < 200_000; c += 997) {
      const p = calculatePrice(c);
      expect(p.professionalNetCents + p.platformRevenueCents).toBe(p.totalCents);
    }
  });
});

describe('estimateUrgentPrice', () => {
  const tow = { baseCents: 15000, perKmCents: 400, nightSurchargeBps: 2000, spreadBps: 1500 };
  it('computes daytime estimate with range', () => {
    const r = estimateUrgentPrice(tow, 10_000, 14);
    expect(r.estimateCents).toBe(19000);
    expect(r.minCents).toBeLessThan(r.estimateCents);
    expect(r.maxCents).toBeGreaterThan(r.estimateCents);
    expect(r.minCents % 100).toBe(0);
  });
  it('adds night surcharge between 22h and 6h', () => {
    expect(estimateUrgentPrice(tow, 10_000, 23).estimateCents).toBe(22800);
    expect(estimateUrgentPrice(tow, 10_000, 5).estimateCents).toBe(22800);
    expect(estimateUrgentPrice(tow, 10_000, 6).estimateCents).toBe(19000);
  });
});

describe('currency input', () => {
  it('fills from the cents side and stays integer', async () => {
    const { centsFromDigits, formatCentsInput } = await import('../src/index.js');
    expect(centsFromDigits('')).toBe(0);
    expect(centsFromDigits('5')).toBe(5);
    expect(centsFromDigits('R$ 120,00')).toBe(12000);
    expect(centsFromDigits('0001500')).toBe(1500);
    expect(Number.isInteger(centsFromDigits('99999999999'))).toBe(true);
    expect(formatCentsInput(12000)).toBe('R$ 120,00');
    expect(formatCentsInput(5)).toBe('R$ 0,05');
  });
});
