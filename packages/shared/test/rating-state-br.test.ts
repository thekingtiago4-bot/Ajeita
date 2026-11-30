import { describe, expect, it } from 'vitest';
import {
  assertTransition,
  bayesianRating,
  canTransition,
  formatBrPhone,
  formatRating,
  InvalidTransitionError,
  isReviewRevealed,
  isTerminal,
  isValidCpf,
  maskPhoneForLog,
  nextStatuses,
  normalizeBrMobile,
  phoneSchema,
} from '../src/index.js';

describe('rating', () => {
  it('pulls few reviews toward the prior', () => {
    expect(bayesianRating(0, 0)).toBe(4.5);
    expect(bayesianRating(5, 1)).toBeCloseTo(4.583, 3);
    expect(bayesianRating(500, 100)).toBeCloseTo(4.976, 3);
  });
  it('rejects impossible aggregates', () => {
    expect(() => bayesianRating(30, 5)).toThrow();
    expect(() => bayesianRating(2, 5)).toThrow();
  });
  it('formats in pt-BR', () => {
    expect(formatRating(4.8333)).toBe('4,8');
    expect(formatRating(5)).toBe('5,0');
  });
  it('reveals blind reviews when both sides reviewed or after 14 days', () => {
    const completedAt = new Date('2026-12-01T00:00:00Z');
    const day = 86_400_000;
    const at = (d: number) => new Date(completedAt.getTime() + d * day);
    expect(
      isReviewRevealed({ completedAt, now: at(1), clientReviewed: true, proReviewed: false }),
    ).toBe(false);
    expect(
      isReviewRevealed({ completedAt, now: at(1), clientReviewed: true, proReviewed: true }),
    ).toBe(true);
    expect(
      isReviewRevealed({ completedAt, now: at(14), clientReviewed: false, proReviewed: false }),
    ).toBe(true);
  });
});

describe('booking state machine', () => {
  it('allows the happy path with the right actors', () => {
    expect(canTransition('PENDING_PAYMENT', 'CONFIRMED', 'SYSTEM')).toBe(true);
    expect(canTransition('CONFIRMED', 'EN_ROUTE', 'PROFESSIONAL')).toBe(true);
    expect(canTransition('EN_ROUTE', 'IN_PROGRESS', 'PROFESSIONAL')).toBe(true);
    expect(canTransition('IN_PROGRESS', 'AWAITING_CONFIRMATION', 'PROFESSIONAL')).toBe(true);
    expect(canTransition('AWAITING_CONFIRMATION', 'COMPLETED', 'CLIENT')).toBe(true);
  });
  it('blocks wrong actors and illegal jumps', () => {
    expect(canTransition('PENDING_PAYMENT', 'CONFIRMED', 'CLIENT')).toBe(false);
    expect(canTransition('CONFIRMED', 'COMPLETED', 'PROFESSIONAL')).toBe(false);
    expect(canTransition('AWAITING_CONFIRMATION', 'COMPLETED', 'PROFESSIONAL')).toBe(false);
    expect(() => assertTransition('COMPLETED', 'CANCELLED', 'SUPPORT')).toThrow(
      InvalidTransitionError,
    );
  });
  it('lists next statuses and terminal states', () => {
    expect(nextStatuses('AWAITING_CONFIRMATION', 'CLIENT')).toEqual(['COMPLETED', 'DISPUTED']);
    expect(isTerminal('COMPLETED')).toBe(true);
    expect(isTerminal('CONFIRMED')).toBe(false);
  });
});

describe('brazilian identifiers', () => {
  it('normalizes mobile numbers', () => {
    expect(normalizeBrMobile('(11) 98765-4321')).toBe('+5511987654321');
    expect(normalizeBrMobile('+55 11 98765 4321')).toBe('+5511987654321');
    expect(normalizeBrMobile('011987654321')).toBe('+5511987654321');
    expect(normalizeBrMobile('1187654321')).toBeNull(); // landline length
    expect(normalizeBrMobile('(11) 88765-4321')).toBeNull(); // not starting with 9
    expect(normalizeBrMobile('(05) 98765-4321')).toBeNull();
  });
  it('formats and masks phones', () => {
    expect(formatBrPhone('+5511987654321')).toBe('(11) 98765-4321');
    expect(maskPhoneForLog('+5511987654321')).toBe('+55 11 9****-4321');
  });
  it('validates CPF', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('529.982.247-24')).toBe(false);
    expect(isValidCpf('111.111.111-11')).toBe(false);
  });
  it('phoneSchema transforms to E.164 with a pt-BR error', () => {
    expect(phoneSchema.parse('11 98765-4321')).toBe('+5511987654321');
    const r = phoneSchema.safeParse('123');
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/celular/);
  });
});

describe('addressInputSchema', () => {
  it('normalizes CEP and UF', async () => {
    const { addressInputSchema, formatAddressLine } = await import('../src/index.js');
    const a = addressInputSchema.parse({
      zip: '01310100',
      street: 'Av. Paulista',
      number: '1000',
      district: 'Bela Vista',
      city: 'São Paulo',
      state: 'sp',
    });
    expect(a.zip).toBe('01310-100');
    expect(a.state).toBe('SP');
    expect(formatAddressLine(a)).toBe('Av. Paulista, 1000 — Bela Vista');
  });
  it('rejects bad CEP, UF and out-of-Brazil coordinates', async () => {
    const { addressInputSchema } = await import('../src/index.js');
    const base = {
      zip: '01310-100',
      street: 'Rua A',
      number: '1',
      district: 'B',
      city: 'C',
      state: 'SP',
    };
    expect(addressInputSchema.safeParse({ ...base, zip: '123' }).success).toBe(false);
    expect(addressInputSchema.safeParse({ ...base, state: 'XX' }).success).toBe(false);
    expect(
      addressInputSchema.safeParse({ ...base, location: { lat: 48.8, lng: 2.3 } }).success,
    ).toBe(false);
  });
});

describe('input masks', () => {
  it('masks phone progressively', async () => {
    const { formatBrPhoneInput } = await import('../src/index.js');
    expect(formatBrPhoneInput('')).toBe('');
    expect(formatBrPhoneInput('1')).toBe('(1');
    expect(formatBrPhoneInput('11987')).toBe('(11) 987');
    expect(formatBrPhoneInput('11987654321')).toBe('(11) 98765-4321');
    expect(formatBrPhoneInput('5511987654321')).toBe('(11) 98765-4321');
    expect(formatBrPhoneInput('119876543219999')).toBe('(11) 98765-4321');
  });
  it('masks CEP', async () => {
    const { formatCepInput } = await import('../src/index.js');
    expect(formatCepInput('01310')).toBe('01310');
    expect(formatCepInput('01310100')).toBe('01310-100');
  });
});

describe('cpf/date input masks', () => {
  it('masks CPF and dates; validates real calendar dates', async () => {
    const { formatCpfInput, formatDateInput, brDateToIso, isoToBrDate } =
      await import('../src/index.js');
    expect(formatCpfInput('529')).toBe('529');
    expect(formatCpfInput('5299822')).toBe('529.982.2');
    expect(formatCpfInput('52998224725')).toBe('529.982.247-25');
    expect(formatDateInput('1005')).toBe('10/05');
    expect(formatDateInput('10051985')).toBe('10/05/1985');
    expect(brDateToIso('10/05/1985')).toBe('1985-05-10');
    expect(brDateToIso('31/02/1990')).toBeNull();
    expect(brDateToIso('10/05')).toBeNull();
    expect(isoToBrDate('1985-05-10')).toBe('10/05/1985');
  });
});
