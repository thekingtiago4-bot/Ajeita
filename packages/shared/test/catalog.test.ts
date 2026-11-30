import { describe, expect, it } from 'vitest';
import { ALL_CATEGORIES, findCategory, SERVICE_CATALOG, URGENT_SHORTCUTS } from '../src/index.js';

describe('catalog', () => {
  it('has unique, url-safe slugs', () => {
    const slugs = [...SERVICE_CATALOG.map((g) => g.slug), ...ALL_CATEGORIES.map((c) => c.slug)];
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
  it('covers the services required by the product brief', () => {
    for (const s of [
      'faxina',
      'marido-de-aluguel',
      'borracheiro',
      'guincho',
      'piscina',
      'jardinagem',
      'pintura',
    ]) {
      expect(findCategory(s), s).toBeDefined();
    }
  });
  it('urgent categories carry pricing and valid commissions', () => {
    for (const cat of ALL_CATEGORIES) {
      expect(cat.commissionBps).toBeGreaterThan(0);
      expect(cat.commissionBps).toBeLessThanOrEqual(2500);
      expect(Number.isInteger(cat.startingPriceCents)).toBe(true);
      if (cat.mode !== 'SCHEDULED') expect(cat.urgent, cat.slug).toBeDefined();
    }
    for (const s of URGENT_SHORTCUTS) expect(findCategory(s)?.mode).not.toBe('SCHEDULED');
  });
});
