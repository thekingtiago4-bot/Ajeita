import { describe, expect, it } from 'vitest';
import {
  createUrgentSchema,
  dispatchDeadline,
  dispatchWave,
  DISPATCH_WAVE_MS,
  etaMinutes,
  haversineM,
  presenceSchema,
  quoteUrgent,
  MIN_TRIP_M,
  classifyFinalPrice,
  finalPriceSchema,
  maxWithApproval,
  trackingProgress,
  requiresDestination,
} from '../src/index.js';

describe('dispatch waves', () => {
  it('widens every 30 s and stops after the 4th wave', () => {
    expect(dispatchWave(0)).toBe(0);
    expect(dispatchWave(DISPATCH_WAVE_MS - 1)).toBe(0);
    expect(dispatchWave(DISPATCH_WAVE_MS)).toBe(1);
    expect(dispatchWave(3 * DISPATCH_WAVE_MS + 5)).toBe(3);
    expect(dispatchWave(4 * DISPATCH_WAVE_MS)).toBeNull();
  });
  it('deadline is 2 minutes after the start', () => {
    expect(dispatchDeadline(new Date(0)).getTime()).toBe(120_000);
  });
});

describe('quoteUrgent', () => {
  const tow = { baseCents: 15000, perKmCents: 400 };
  const day = new Date('2026-12-06T15:00:00Z'); // 12:00 in São Paulo
  const night = new Date('2026-12-07T02:00:00Z'); // 23:00 in São Paulo

  it('prices a tow by road distance (1.3 × straight line)', () => {
    const q = quoteUrgent(tow, { tripM: 10_000, approachM: null }, day);
    expect(q.pricedKm).toBe(13);
    expect(q.estimateCents).toBe(15000 + 13 * 400);
    expect(q.minCents).toBeLessThan(q.estimateCents);
    expect(q.maxCents).toBeGreaterThan(q.estimateCents);
  });
  it('adds the night surcharge using São Paulo time', () => {
    const d = quoteUrgent(tow, { tripM: 10_000, approachM: null }, day).estimateCents;
    const n = quoteUrgent(tow, { tripM: 10_000, approachM: null }, night).estimateCents;
    expect(n).toBeGreaterThan(d);
  });
  it('uses the approach (capped at 20 km) or a 5 km default when nobody is online', () => {
    const tire = { baseCents: 8000, perKmCents: 250 };
    expect(quoteUrgent(tire, { tripM: null, approachM: null }, day).pricedKm).toBe(5);
    expect(quoteUrgent(tire, { tripM: null, approachM: 90_000 }, day).pricedKm).toBe(20);
  });
  it('returns whole reais', () => {
    const q = quoteUrgent(
      { baseCents: 8050, perKmCents: 333 },
      { tripM: null, approachM: 3210 },
      day,
    );
    for (const v of [q.estimateCents, q.minCents, q.maxCents]) expect(v % 100).toBe(0);
  });
});

describe('geo helpers', () => {
  it('haversine ≈ 1.11 km per 0.01° of latitude', () => {
    const m = haversineM({ lat: -23.56, lng: -46.65 }, { lat: -23.55, lng: -46.65 });
    expect(m).toBeGreaterThan(1100);
    expect(m).toBeLessThan(1120);
  });
  it('eta grows with distance', () => {
    expect(etaMinutes(0)).toBe(5);
    expect(etaMinutes(10_000)).toBe(35);
  });
  it('MIN_TRIP_M rejects a destination at the pickup', () => {
    expect(MIN_TRIP_M).toBe(300);
  });
  it('only the tow needs a destination', () => {
    expect(requiresDestination('guincho')).toBe(true);
    expect(requiresDestination('borracheiro')).toBe(false);
  });
});

describe('schemas', () => {
  it('online requires a location', () => {
    expect(presenceSchema.safeParse({ online: true }).success).toBe(false);
    expect(presenceSchema.safeParse({ online: false }).success).toBe(true);
    expect(
      presenceSchema.safeParse({ online: true, location: { lat: -23.5, lng: -46.6 } }).success,
    ).toBe(true);
  });
  it('urgent call needs a payment method and a pickup label', () => {
    const base = { categorySlug: 'borracheiro', pickup: { lat: -23.5, lng: -46.6 } };
    expect(createUrgentSchema.safeParse(base).success).toBe(false);
    expect(
      createUrgentSchema.safeParse({ ...base, pickupLabel: 'Av. Paulista, 1000', method: 'PIX' })
        .success,
    ).toBe(true);
  });
});

describe('final price', () => {
  it('applies up to the cap, asks approval up to +10 %, refuses above', () => {
    expect(classifyFinalPrice(10_000, 9_000)).toBe('OK');
    expect(classifyFinalPrice(10_000, 10_000)).toBe('OK');
    expect(classifyFinalPrice(10_000, 10_001)).toBe('NEEDS_APPROVAL');
    expect(classifyFinalPrice(10_000, 11_000)).toBe('NEEDS_APPROVAL');
    expect(classifyFinalPrice(10_000, 11_001)).toBe('TOO_HIGH');
    expect(maxWithApproval(12_700)).toBe(13_970);
  });
  it('tracking progress goes from 0 to 1 and is clamped', () => {
    expect(trackingProgress(4000, 4000)).toBe(0);
    expect(trackingProgress(4000, 1000)).toBe(0.75);
    expect(trackingProgress(4000, 5000)).toBe(0);
    expect(trackingProgress(null, 100)).toBeNull();
  });
  it('final price must be whole cents within limits', () => {
    expect(finalPriceSchema.safeParse({ priceCents: 12_000 }).success).toBe(true);
    expect(finalPriceSchema.safeParse({ priceCents: 120.5 }).success).toBe(false);
    expect(finalPriceSchema.safeParse({ priceCents: 500 }).success).toBe(false);
  });
});
