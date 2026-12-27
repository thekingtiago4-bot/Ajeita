import { describe, expect, it } from 'vitest';
import {
  bookableStarts,
  bookingActionsFor,
  BOOKING_STATUSES,
  canTransition,
  createServiceRequestSchema,
  fitsAvailability,
  formatSaoPaulo,
  saoPauloParts,
  saoPauloToUtc,
} from '../src/index.js';

const weekdays = [1, 2, 3, 4, 5].flatMap((weekday) => [
  { weekday, startMinute: 480, endMinute: 720 },
  { weekday, startMinute: 780, endMinute: 1080 },
]);

describe('São Paulo time helpers', () => {
  it('converts local wall clock to UTC (UTC−3)', () => {
    expect(saoPauloToUtc('2026-12-07', 9 * 60).toISOString()).toBe('2026-12-07T12:00:00.000Z');
    expect(saoPauloParts(new Date('2026-12-07T02:30:00Z'))).toEqual({
      weekday: 0,
      minuteOfDay: 23 * 60 + 30,
      date: '2026-12-06',
    });
  });
  it('formats in pt-BR local time', () => {
    expect(formatSaoPaulo('2026-12-07T17:00:00Z')).toMatch(/7 de dez.* · 14:00|7 dez.* · 14:00/);
  });
});

describe('availability fit', () => {
  it('requires the whole job inside one slot', () => {
    expect(fitsAvailability(weekdays, saoPauloToUtc('2026-12-07', 8 * 60), 240)).toBe(true); // Mon 08–12
    expect(fitsAvailability(weekdays, saoPauloToUtc('2026-12-07', 10 * 60), 180)).toBe(false); // crosses lunch
    expect(fitsAvailability(weekdays, saoPauloToUtc('2026-12-06', 9 * 60), 60)).toBe(false); // Sunday
  });
  it('lists bookable starts honoring the 2h lead time', () => {
    const now = saoPauloToUtc('2026-12-07', 9 * 60 + 30);
    const starts = bookableStarts(weekdays, '2026-12-07', 120, now).map(
      (d) => saoPauloParts(d).minuteOfDay / 60,
    );
    expect(starts).toEqual([13, 14, 15, 16]);
  });
});

describe('booking actions', () => {
  it('only offers actions the state machine allows', () => {
    const actorOf = { CLIENT: 'CLIENT', PROFESSIONAL: 'PROFESSIONAL' } as const;
    const target = {
      EN_ROUTE: 'EN_ROUTE',
      IN_PROGRESS: 'IN_PROGRESS',
      AWAITING_CONFIRMATION: 'AWAITING_CONFIRMATION',
      CONFIRM: 'COMPLETED',
      CANCEL: 'CANCELLED',
    } as const;
    for (const status of BOOKING_STATUSES) {
      for (const role of ['CLIENT', 'PROFESSIONAL'] as const) {
        for (const action of bookingActionsFor(status, role)) {
          if (action === 'PAY') {
            expect(status).toBe('PENDING_PAYMENT');
            continue;
          }
          // Price actions are added by the API for urgent bookings; they do not change status.
          if (action === 'SET_FINAL_PRICE' || action === 'ANSWER_PRICE') continue;
          expect(
            canTransition(status, target[action], actorOf[role]),
            `${role} ${status} -> ${action}`,
          ).toBe(true);
        }
      }
    }
  });
});

describe('createServiceRequestSchema', () => {
  it('validates the date window', () => {
    const base = {
      categorySlug: 'faxina',
      title: 'Faxina completa',
      description: 'Apartamento de 2 quartos, sem animais.',
      addressId: '5b0b3c2e-8f86-4a0a-9a3e-0d5d4c1e2f3a',
    };
    expect(
      createServiceRequestSchema.safeParse({
        ...base,
        preferredStart: '2026-12-08T12:00:00Z',
        preferredEnd: '2026-12-09T12:00:00Z',
      }).success,
    ).toBe(true);
    expect(
      createServiceRequestSchema.safeParse({
        ...base,
        preferredStart: '2026-12-09T12:00:00Z',
        preferredEnd: '2026-12-08T12:00:00Z',
      }).success,
    ).toBe(false);
  });
});
