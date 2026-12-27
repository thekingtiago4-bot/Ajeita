import { describe, expect, it } from 'vitest';
import {
  formatChatTime,
  notificationCopy,
  registerDeviceSchema,
  sendMessageSchema,
} from '../src/index.js';

describe('notificationCopy', () => {
  it('formats money and names in pt-BR', () => {
    expect(
      notificationCopy({
        type: 'PROPOSAL_RECEIVED',
        proName: 'Ana',
        priceCents: 16000,
        title: 'Grama',
      }),
    ).toEqual({
      title: 'Nova proposta: R$ 160',
      body: 'Ana respondeu ao pedido “Grama”.',
    });
    expect(notificationCopy({ type: 'BOOKING_COMPLETED', netCents: 14080 }).body).toBe(
      'R$ 140,80 serão repassados para você.',
    );
  });
  it('truncates long message previews', () => {
    const r = notificationCopy({
      type: 'MESSAGE_RECEIVED',
      from: 'Carla',
      preview: 'x'.repeat(200),
    });
    expect(r.body).toHaveLength(80);
    expect(r.body.endsWith('…')).toBe(true);
  });
  it('handles missing district', () => {
    expect(
      notificationCopy({ type: 'REQUEST_NEW_OPPORTUNITY', category: 'Diarista', district: null })
        .body,
    ).toMatch(/perto de você/);
  });
});

describe('messaging schemas', () => {
  it('trims and bounds messages', () => {
    expect(sendMessageSchema.parse({ body: '  oi  ' }).body).toBe('oi');
    expect(sendMessageSchema.safeParse({ body: '   ' }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ body: 'x'.repeat(1001) }).success).toBe(false);
  });
  it('only accepts Expo push tokens', () => {
    expect(
      registerDeviceSchema.safeParse({
        token: 'ExponentPushToken[abc_123-XYZ]',
        platform: 'android',
      }).success,
    ).toBe(true);
    expect(
      registerDeviceSchema.safeParse({ token: 'javascript:alert(1)', platform: 'android' }).success,
    ).toBe(false);
  });
});

describe('formatChatTime', () => {
  const now = new Date('2026-12-06T18:00:00Z'); // 15:00 in São Paulo
  it('shows the São Paulo clock time for today', () => {
    expect(formatChatTime('2026-12-06T12:05:00Z', now)).toBe('09:05');
  });
  it('treats 01:00 UTC as the previous São Paulo day', () => {
    expect(formatChatTime('2026-12-06T01:00:00Z', now)).toBe('ontem');
  });
  it('shows day/month for older messages', () => {
    expect(formatChatTime('2026-12-01T15:00:00Z', now)).toBe('01/12');
  });
});

describe('urgent notification copy', () => {
  it('shows distance with a decimal comma and the net payout', () => {
    expect(
      notificationCopy({
        type: 'URGENT_OFFER',
        category: 'Borracheiro',
        distanceKm: 2.5,
        netCents: 9840,
      }).body,
    ).toBe('A 2,5 km de você · você recebe R$ 98,40. Aceite rápido!');
  });
  it('tells the client nothing was charged when nobody accepts', () => {
    expect(
      notificationCopy({ type: 'URGENT_NO_PROFESSIONAL', category: 'Guincho' }).body,
    ).toContain('Nada foi cobrado');
  });
});
