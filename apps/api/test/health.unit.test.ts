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
    expect(loadEnv({ CORS_ORIGINS: 'http://a, http://b' }).CORS_ORIGINS).toEqual([
      'http://a',
      'http://b',
    ]);
  });
  it('rejects invalid values', () => {
    expect(() => loadEnv({ NODE_ENV: 'staging' })).toThrow(/Invalid environment/);
  });
});
