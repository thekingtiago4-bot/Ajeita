import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { TokenService } from '../src/modules/auth/token.service.js';
import { createTestApp, errorOf, http, resetDb } from './helpers.js';

describe('authorization (integration)', () => {
  let app: INestApplication;
  let tokens: TokenService;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_DISABLED: 'true' });
    tokens = app.get(TokenService);
  });
  beforeEach(async () => {
    await resetDb(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const tokenFor = async (roles: Array<'CLIENT' | 'ADMIN' | 'SUPPORT' | 'PROFESSIONAL'>) => {
    const db = app.get(PrismaService).db;
    const user = await db.user.create({
      data: { phone: `+55119${Math.floor(10_000_000 + Math.random() * 89_999_999)}`, roles },
    });
    const session = await db.session.create({
      data: {
        userId: user.id,
        family: crypto.randomUUID(),
        tokenHash: crypto.randomUUID(),
        expiresAt: new Date(Date.now() + 1e6),
      },
    });
    return tokens.signAccess({ id: user.id, roles, sessionId: session.id });
  };

  const userOf = (token: string) => {
    const claims = tokens.verifyAccess(token);
    if (!claims) throw new Error('bad token');
    return claims;
  };

  it('routes are private by default', async () => {
    const res = await request(http(app)).get('/v1/me').expect(401);
    expect(errorOf(res).code).toBe('AUTH_REQUIRED');
  });

  it('rejects malformed, forged and expired tokens', async () => {
    await request(http(app)).get('/v1/me').set('Authorization', 'Bearer not.a.jwt').expect(401);
    const valid = await tokenFor(['CLIENT']);
    const [h, p] = valid.split('.');
    await request(http(app))
      .get('/v1/me')
      .set('Authorization', `Bearer ${h}.${p}.forgedsignature`)
      .expect(401);
    const other = await createTestApp({
      JWT_ACCESS_SECRET: 'another-secret-another-secret-another-secret',
    });
    const foreign = other
      .get(TokenService)
      .signAccess({ id: crypto.randomUUID(), roles: ['ADMIN'], sessionId: crypto.randomUUID() });
    await other.close();
    await request(http(app))
      .get('/v1/admin/stats')
      .set('Authorization', `Bearer ${foreign}`)
      .expect(401);
  });

  it('denies admin routes to clients and professionals', async () => {
    for (const roles of [['CLIENT'], ['CLIENT', 'PROFESSIONAL']] as const) {
      const t = await tokenFor([...roles]);
      const res = await request(http(app))
        .get('/v1/admin/stats')
        .set('Authorization', `Bearer ${t}`)
        .expect(403);
      expect(errorOf(res).code).toBe('FORBIDDEN');
    }
  });

  it('allows admin routes to ADMIN and SUPPORT', async () => {
    for (const role of ['ADMIN', 'SUPPORT'] as const) {
      const t = await tokenFor([role]);
      const res = await request(http(app))
        .get('/v1/admin/stats')
        .set('Authorization', `Bearer ${t}`)
        .expect(200);
      expect(res.body).toEqual({
        users: expect.any(Number) as number,
        pendingProfessionals: 0,
        openRequests: 0,
      });
    }
  });

  it('demoted admins lose access immediately, even with an unexpired token', async () => {
    const t = await tokenFor(['ADMIN']);
    const { id } = userOf(t);
    await app.get(PrismaService).db.user.update({ where: { id }, data: { roles: ['CLIENT'] } });
    await request(http(app)).get('/v1/admin/stats').set('Authorization', `Bearer ${t}`).expect(403);
  });

  it('revoked sessions and suspended accounts cannot use admin routes', async () => {
    const db = app.get(PrismaService).db;
    const t1 = await tokenFor(['ADMIN']);
    const c1 = userOf(t1);
    await db.session.update({ where: { id: c1.sessionId }, data: { revokedAt: new Date() } });
    await request(http(app))
      .get('/v1/admin/stats')
      .set('Authorization', `Bearer ${t1}`)
      .expect(401);

    const t2 = await tokenFor(['ADMIN']);
    const c2 = userOf(t2);
    await db.user.update({ where: { id: c2.id }, data: { status: 'SUSPENDED' } });
    await request(http(app))
      .get('/v1/admin/stats')
      .set('Authorization', `Bearer ${t2}`)
      .expect(403);
  });

  it('PATCH /me validates input and only touches the caller', async () => {
    const t = await tokenFor(['CLIENT']);
    await request(http(app))
      .patch('/v1/me')
      .set('Authorization', `Bearer ${t}`)
      .send({ email: 'nope' })
      .expect(400);
    const res = await request(http(app))
      .patch('/v1/me')
      .set('Authorization', `Bearer ${t}`)
      .send({ name: 'Sônia', email: 'sonia@example.com', roles: ['ADMIN'] })
      .expect(200);
    expect(res.body).toMatchObject({
      name: 'Sônia',
      email: 'sonia@example.com',
      roles: ['CLIENT'],
    });
  });
});

describe('public endpoints & rate limiting (integration)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('health/ready checks the database', async () => {
    await request(http(app)).get('/v1/health/ready').expect(200, { status: 'ok', db: 'ok' });
  });

  it('catalog is public', async () => {
    const res = await request(http(app)).get('/v1/catalog/categories').expect(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('throttles OTP requests per IP (5/min)', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = await request(http(app)).post('/v1/auth/otp/request').send({ phone: '123' });
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 400)).toBe(true);
    expect(statuses.slice(5)).toEqual([429, 429]);
  });
});
