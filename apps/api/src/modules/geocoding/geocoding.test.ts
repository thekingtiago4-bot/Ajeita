import { describe, expect, it } from 'vitest';
import { CityCentroidGeocoder } from './geocoding.provider.js';

describe('CityCentroidGeocoder', () => {
  const g = new CityCentroidGeocoder();
  const addr = { street: 'R', number: '1', district: 'D', zip: '01000-000' };
  it('matches city names ignoring accents, case and spacing', async () => {
    const r = await g.geocode({ ...addr, city: '  São   PAULO ', state: 'sp' });
    expect(r?.precision).toBe('CITY');
    expect(r?.point.lat).toBeCloseTo(-23.55, 1);
  });
  it('returns null for unknown cities', async () => {
    expect(await g.geocode({ ...addr, city: 'Cidade Inexistente', state: 'SP' })).toBeNull();
  });
});
