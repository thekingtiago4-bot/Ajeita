import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { createTestApp, http } from './helpers.js';

describe('health & error envelope', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET /v1/health returns ok', async () => {
    const res = await request(http(app)).get('/v1/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok' });
  });

  it('sets security headers', async () => {
    const res = await request(http(app)).get('/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('unknown routes use the standard error envelope', async () => {
    const res = await request(http(app)).get('/v1/nope').expect(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: expect.any(String) as string },
    });
  });
});

describe('loadEnv', () => {
  it('parses CORS origins list', () => {
    expect(loadEnv({ NODE_ENV: 'test', CORS_ORIGINS: 'http://a, http://b' }).CORS_ORIGINS).toEqual([
      'http://a',
      'http://b',
    ]);
  });
  it('refuses dev secrets, fake SMS/payments and disabled throttling in production', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(
      /JWT_ACCESS_SECRET.*OTP_PEPPER.*SMS_PROVIDER/,
    );
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(
      /PAYMENT_WEBHOOK_SECRET.*SMS_PROVIDER.*PAYMENT_PROVIDER/,
    );
    expect(() => loadEnv({ NODE_ENV: 'development', THROTTLE_DISABLED: 'true' })).toThrow(
      /THROTTLE_DISABLED/,
    );
  });
  it('fails closed when NODE_ENV is missing', () => {
    expect(() => loadEnv({})).toThrow(/NODE_ENV/);
  });
  it('rejects short secrets', () => {
    expect(() => loadEnv({ NODE_ENV: 'test', JWT_ACCESS_SECRET: 'short' })).toThrow(/at least 32/);
  });
  it('rejects invalid values', () => {
    expect(() => loadEnv({ NODE_ENV: 'staging' })).toThrow(/Invalid environment/);
  });
});
