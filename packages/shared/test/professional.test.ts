import { describe, expect, it } from 'vitest';
import {
  ageOn,
  availabilitySchema,
  minuteToHHMM,
  onboardingChecklist,
  proProfileUpdateSchema,
  servicePackageSchema,
} from '../src/index.js';

describe('ageOn', () => {
  it('counts whole years and respects birthdays', () => {
    const now = new Date('2026-11-30T12:00:00Z');
    expect(ageOn('2008-11-30', now)).toBe(18);
    expect(ageOn('2008-12-01', now)).toBe(17);
    expect(ageOn('1980-02-29', now)).toBe(46);
  });
});

describe('proProfileUpdateSchema', () => {
  it('normalizes CPF and validates age', () => {
    const r = proProfileUpdateSchema.parse({ cpf: '529.982.247-25', birthDate: '1985-05-10' });
    expect(r.cpf).toBe('52998224725');
    expect(
      proProfileUpdateSchema.safeParse({ birthDate: '2015-01-01' }).error?.issues[0]?.message,
    ).toMatch(/18 anos/);
    expect(proProfileUpdateSchema.safeParse({ cpf: '111.111.111-11' }).success).toBe(false);
  });
  it('limits categories and rejects duplicates', () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ slug: `cat-${i}` }));
    expect(proProfileUpdateSchema.safeParse({ categories: six }).success).toBe(false);
    expect(
      proProfileUpdateSchema.safeParse({ categories: [{ slug: 'faxina' }, { slug: 'faxina' }] })
        .success,
    ).toBe(false);
    expect(
      proProfileUpdateSchema.parse({ categories: [{ slug: 'faxina' }] }).categories?.[0]
        ?.yearsExperience,
    ).toBe(0);
  });
});

describe('availabilitySchema', () => {
  it('accepts split shifts and rejects overlaps', () => {
    expect(
      availabilitySchema.safeParse({
        slots: [
          { weekday: 1, startMinute: 480, endMinute: 720 },
          { weekday: 1, startMinute: 780, endMinute: 1080 },
        ],
      }).success,
    ).toBe(true);
    expect(
      availabilitySchema.safeParse({
        slots: [
          { weekday: 1, startMinute: 480, endMinute: 720 },
          { weekday: 1, startMinute: 700, endMinute: 900 },
        ],
      }).success,
    ).toBe(false);
    expect(
      availabilitySchema.safeParse({ slots: [{ weekday: 2, startMinute: 600, endMinute: 600 }] })
        .success,
    ).toBe(false);
  });
});

describe('servicePackageSchema', () => {
  it('enforces price in integer cents with a floor', () => {
    const base = { categorySlug: 'faxina', title: 'Faxina completa', durationMin: 360 };
    expect(servicePackageSchema.safeParse({ ...base, priceCents: 18000 }).success).toBe(true);
    expect(servicePackageSchema.safeParse({ ...base, priceCents: 180.5 }).success).toBe(false);
    expect(servicePackageSchema.safeParse({ ...base, priceCents: 500 }).success).toBe(false);
  });
});

describe('onboardingChecklist', () => {
  const none = { DOCUMENT: false, SELFIE: false, BACKGROUND_CHECK: false };
  it('lists every missing item for a fresh draft', () => {
    const steps = onboardingChecklist({
      displayName: null,
      hasCpf: false,
      birthDate: null,
      categoryCount: 0,
      needsBackgroundCheck: true,
      hasBaseLocation: false,
      documents: none,
    });
    expect(steps.every((s) => !s.done)).toBe(true);
    expect(steps.find((s) => s.key === 'documents')?.missing).toContain('Certidão de antecedentes');
  });
  it('does not require background check for outdoor/automotive categories', () => {
    const steps = onboardingChecklist({
      displayName: 'Josué',
      hasCpf: true,
      birthDate: '1985-01-01',
      categoryCount: 1,
      needsBackgroundCheck: false,
      hasBaseLocation: true,
      documents: { DOCUMENT: true, SELFIE: true, BACKGROUND_CHECK: false },
    });
    expect(steps.every((s) => s.done)).toBe(true);
  });
  it('formats minutes', () => {
    expect(minuteToHHMM(480)).toBe('08:00');
    expect(minuteToHHMM(1439)).toBe('23:59');
  });
});
