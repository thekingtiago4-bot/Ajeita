import { describe, expect, it } from 'vitest';
import {
  canClientSkip,
  canProDecline,
  isOccurrence,
  nthWeekdayOf,
  occurrencesBetween,
  recurrenceLabel,
  recurringActionsFor,
} from '../src/recurring.js';

// Tuesday 2027-01-05 09:00 in São Paulo = 12:00 UTC.
const anchor = new Date('2027-01-05T12:00:00Z');
const day = 86_400_000;

describe('recurring plans', () => {
  it('weekly and every-other-week dates keep weekday and time', () => {
    const w = occurrencesBetween(
      { frequency: 'WEEKLY', anchor },
      new Date('2027-01-06T00:00:00Z'),
      new Date('2027-01-27T00:00:00Z'),
    );
    expect(w.map((d) => d.toISOString())).toEqual([
      '2027-01-12T12:00:00.000Z',
      '2027-01-19T12:00:00.000Z',
      '2027-01-26T12:00:00.000Z',
    ]);
    const b = occurrencesBetween(
      { frequency: 'BIWEEKLY', anchor },
      anchor,
      new Date(anchor.getTime() + 30 * day),
    );
    expect(b.map((d) => d.toISOString())).toEqual([
      '2027-01-19T12:00:00.000Z',
      '2027-02-02T12:00:00.000Z',
    ]);
  });

  it('starts after the anchor: the anchor is the source booking itself', () => {
    const r = occurrencesBetween(
      { frequency: 'WEEKLY', anchor },
      new Date('2026-12-01T00:00:00Z'),
      new Date(anchor.getTime() + 7 * day),
    );
    expect(r).toEqual([new Date(anchor.getTime() + 7 * day)]);
    expect(isOccurrence({ frequency: 'WEEKLY', anchor }, anchor)).toBe(false);
  });

  it('monthly repeats on the same nth weekday (1st Tuesday)', () => {
    expect(nthWeekdayOf(anchor)).toBe(1);
    const m = occurrencesBetween(
      { frequency: 'MONTHLY', anchor },
      anchor,
      new Date('2027-04-30T00:00:00Z'),
    );
    expect(m.map((d) => d.toISOString().slice(0, 10))).toEqual([
      '2027-02-02',
      '2027-03-02',
      '2027-04-06',
    ]);
    expect(m.every((d) => d.getUTCHours() === 12)).toBe(true);
  });

  it('a 5th weekday becomes the 4th, every month', () => {
    const fifth = new Date('2027-03-30T12:00:00Z'); // 5th Tuesday of March
    expect(nthWeekdayOf(fifth)).toBe(4);
    const m = occurrencesBetween(
      { frequency: 'MONTHLY', anchor: fifth },
      new Date('2027-04-01T00:00:00Z'),
      new Date('2027-05-31T00:00:00Z'),
    );
    expect(m.map((d) => d.toISOString().slice(0, 10))).toEqual(['2027-04-27', '2027-05-25']);
  });

  it('late evening in São Paulo is the next day in UTC and still keeps the local weekday', () => {
    const late = new Date('2027-01-06T01:30:00Z'); // Tue 22:30 in São Paulo
    expect(recurrenceLabel({ frequency: 'WEEKLY', anchor: late })).toBe(
      'Toda semana · terça-feira às 22h30',
    );
    const m = occurrencesBetween(
      { frequency: 'MONTHLY', anchor: late },
      late,
      new Date('2027-02-28T00:00:00Z'),
    );
    expect(m.map((d) => d.toISOString())).toEqual(['2027-02-03T01:30:00.000Z']);
  });

  it('labels and membership', () => {
    expect(recurrenceLabel({ frequency: 'BIWEEKLY', anchor })).toBe(
      'A cada 15 dias · terça-feira às 9h',
    );
    expect(recurrenceLabel({ frequency: 'MONTHLY', anchor })).toBe(
      'Todo mês · 1ª terça-feira às 9h',
    );
    expect(isOccurrence({ frequency: 'WEEKLY', anchor }, new Date('2027-01-19T12:00:00Z'))).toBe(
      true,
    );
    expect(isOccurrence({ frequency: 'WEEKLY', anchor }, new Date('2027-01-19T13:00:00Z'))).toBe(
      false,
    );
    expect(isOccurrence({ frequency: 'BIWEEKLY', anchor }, new Date('2027-01-12T12:00:00Z'))).toBe(
      false,
    );
  });

  it('who can do what', () => {
    expect(recurringActionsFor('ACTIVE', 'CLIENT')).toEqual(['PAUSE', 'CANCEL']);
    expect(recurringActionsFor('PAUSED', 'CLIENT')).toEqual(['RESUME', 'CANCEL']);
    expect(recurringActionsFor('ACTIVE', 'PROFESSIONAL')).toEqual(['END']);
    expect(recurringActionsFor('CANCELLED', 'CLIENT')).toEqual([]);
    const now = new Date('2027-01-01T12:00:00Z');
    expect(canClientSkip(anchor, null, now)).toBe(true);
    expect(canClientSkip(anchor, 'PENDING_PAYMENT', now)).toBe(true);
    expect(canClientSkip(anchor, 'CONFIRMED', now)).toBe(false);
    expect(canClientSkip(new Date('2026-12-31T00:00:00Z'), null, now)).toBe(false);
    expect(canProDecline(new Date(now.getTime() + 7 * day), 'CONFIRMED', now)).toBe(true);
    expect(canProDecline(new Date(now.getTime() + 6 * day), null, now)).toBe(false);
    expect(canProDecline(new Date(now.getTime() + 8 * day), 'IN_PROGRESS', now)).toBe(false);
  });
});
