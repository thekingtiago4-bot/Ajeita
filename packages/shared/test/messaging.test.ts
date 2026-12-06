import { describe, expect, it } from 'vitest';
import { notificationCopy, registerDeviceSchema, sendMessageSchema } from '../src/index.js';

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
