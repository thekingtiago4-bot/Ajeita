import { describe, expect, it } from 'vitest';
import { calculateCancellationFee } from '../src/index.js';

const now = new Date('2026-12-01T12:00:00Z');
const h = (n: number) => new Date(now.getTime() + n * 3_600_000);
const base = { priceCents: 18000, now, enRoute: false } as const;

describe('calculateCancellationFee', () => {
  it('is free for scheduled bookings ≥ 2h ahead', () => {
    expect(
      calculateCancellationFee({
        ...base,
        actor: 'CLIENT',
        mode: 'SCHEDULED',
        scheduledStart: h(2),
      }),
    ).toEqual({ feeCents: 0, refundCents: 18000, reason: 'FREE_WINDOW' });
  });
  it('charges 20% (min R$15) under 2h', () => {
    const r = calculateCancellationFee({
      ...base,
      actor: 'CLIENT',
      mode: 'SCHEDULED',
      scheduledStart: h(1),
    });
    expect(r).toEqual({ feeCents: 3600, refundCents: 14400, reason: 'LATE_SCHEDULED' });
    const cheap = calculateCancellationFee({
      ...base,
      priceCents: 5000,
      actor: 'CLIENT',
      mode: 'SCHEDULED',
      scheduledStart: h(1),
    });
    expect(cheap.feeCents).toBe(1500);
  });
  it('charges 30% (min R$20) when professional is en route', () => {
    const r = calculateCancellationFee({
      ...base,
      enRoute: true,
      actor: 'CLIENT',
      mode: 'SCHEDULED',
      scheduledStart: h(5),
    });
    expect(r.feeCents).toBe(5400);
    expect(r.reason).toBe('EN_ROUTE');
  });
  it('never charges more than the price', () => {
    const r = calculateCancellationFee({
      ...base,
      priceCents: 1000,
      actor: 'CLIENT',
      mode: 'SCHEDULED',
      scheduledStart: h(0.5),
    });
    expect(r).toEqual({ feeCents: 1000, refundCents: 0, reason: 'LATE_SCHEDULED' });
  });
  it('urgent: free within 2 minutes of acceptance, fixed fee after', () => {
    const accepted = new Date(now.getTime() - 60_000);
    expect(
      calculateCancellationFee({ ...base, actor: 'CLIENT', mode: 'URGENT', acceptedAt: accepted })
        .feeCents,
    ).toBe(0);
    const late = new Date(now.getTime() - 3 * 60_000);
    expect(
      calculateCancellationFee({
        ...base,
        actor: 'CLIENT',
        mode: 'URGENT',
        acceptedAt: late,
        urgentLateFeeCents: 4000,
      }),
    ).toEqual({ feeCents: 4000, refundCents: 14000, reason: 'URGENT_LATE' });
  });
  it('full refund when the professional cancels', () => {
    expect(
      calculateCancellationFee({
        ...base,
        enRoute: true,
        actor: 'PROFESSIONAL',
        mode: 'SCHEDULED',
        scheduledStart: h(0.1),
      }).refundCents,
    ).toBe(18000);
  });
  it('requires scheduledStart for scheduled mode', () => {
    expect(() =>
      calculateCancellationFee({ ...base, actor: 'CLIENT', mode: 'SCHEDULED' }),
    ).toThrow();
  });
});
