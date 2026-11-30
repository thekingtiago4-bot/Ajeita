import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptField, encryptField } from './encryption.js';

describe('field encryption', () => {
  const key = randomBytes(32);
  it('round-trips and uses a fresh IV each time', () => {
    const a = encryptField(key, '52998224725');
    const b = encryptField(key, '52998224725');
    expect(a).not.toBe(b);
    expect(a).not.toContain('52998224725');
    expect(decryptField(key, a)).toBe('52998224725');
  });
  it('detects tampering and wrong keys', () => {
    const c = encryptField(key, 'secret');
    const parts = c.split('.');
    const flipped = [
      parts[0],
      parts[1],
      parts[2],
      Buffer.from('zzzzzz').toString('base64url'),
    ].join('.');
    expect(() => decryptField(key, flipped)).toThrow();
    expect(() => decryptField(randomBytes(32), c)).toThrow();
    expect(() => decryptField(key, 'v2.a.b.c')).toThrow(/Unsupported/);
  });
});
