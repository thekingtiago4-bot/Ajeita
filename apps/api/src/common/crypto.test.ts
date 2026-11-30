import { describe, expect, it } from 'vitest';
import { generateOpaqueToken, generateOtpCode, hmac, safeEqualHex } from './crypto.js';

describe('crypto helpers', () => {
  it('generates 6-digit codes with leading zeros preserved', () => {
    for (let i = 0; i < 500; i++) expect(generateOtpCode()).toMatch(/^\d{6}$/);
  });
  it('generates unique url-safe 256-bit tokens', () => {
    const a = generateOpaqueToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(generateOpaqueToken());
  });
  it('compares digests in constant time and handles length mismatch', () => {
    const h = hmac('pepper', 'x');
    expect(safeEqualHex(h, hmac('pepper', 'x'))).toBe(true);
    expect(safeEqualHex(h, hmac('pepper', 'y'))).toBe(false);
    expect(safeEqualHex(h, 'abcd')).toBe(false);
  });
});
