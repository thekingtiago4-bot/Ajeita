import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FakeSmsProvider } from '../src/modules/sms/sms.provider.js';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { createTestApp, errorOf, http, nextPhone, resetDb } from './helpers.js';

interface Tokens {
  accessToken: string;
  refreshToken: string;
  isNewUser?: boolean;
}

describe('auth (integration)', () => {
  let app: INestApplication;
  let sms: FakeSmsProvider;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_DISABLED: 'true', OTP_RESEND_COOLDOWN_SEC: '0' });
    sms = app.get(FakeSmsProvider);
  });
  beforeEach(async () => {
    await resetDb(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const requestCode = async (phone: string) => {
    await request(http(app)).post('/v1/auth/otp/request').send({ phone }).expect(202);
    const code = sms.lastCodeFor(phone);
    if (!code) throw new Error('no code sent');
    return code;
  };

  const signUp = async (phone = nextPhone()): Promise<Tokens & { phone: string }> => {
    const code = await requestCode(phone);
    const res = await request(http(app))
      .post('/v1/auth/otp/verify')
      .send({ phone, code, name: 'Carla Teste', acceptTerms: true })
      .expect(200);
    return { ...(res.body as Tokens), phone };
  };

  it('signs up a new user, records consents and returns tokens', async () => {
    const { accessToken, refreshToken, isNewUser, phone } = await signUp();
    expect(isNewUser).toBe(true);
    expect(accessToken.split('.')).toHaveLength(3);
    expect(refreshToken.length).toBeGreaterThanOrEqual(40);

    const me = await request(http(app))
      .get('/v1/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(me.body).toMatchObject({ phone, name: 'Carla Teste', roles: ['CLIENT'] });

    const consents = await app
      .get(PrismaService)
      .db.consent.findMany({ where: { user: { phone } } });
    expect(consents.map((c) => c.document).sort()).toEqual(['PRIVACY', 'TERMS']);
  });

  it('accepts formatted phone numbers and normalizes them', async () => {
    await request(http(app))
      .post('/v1/auth/otp/request')
      .send({ phone: '(11) 98888-7777' })
      .expect(202);
    expect(sms.lastCodeFor('+5511988887777')).toMatch(/^\d{6}$/);
  });

  it('rejects invalid phones with the validation envelope', async () => {
    const res = await request(http(app))
      .post('/v1/auth/otp/request')
      .send({ phone: '123' })
      .expect(400);
    expect(errorOf(res).code).toBe('VALIDATION_FAILED');
    expect(errorOf(res).message).toMatch(/celular/);
  });

  it('requires name + terms for new accounts without consuming the code', async () => {
    const phone = nextPhone();
    const code = await requestCode(phone);
    const res = await request(http(app))
      .post('/v1/auth/otp/verify')
      .send({ phone, code })
      .expect(422);
    expect(errorOf(res).code).toBe('AUTH_PROFILE_REQUIRED');
    await request(http(app))
      .post('/v1/auth/otp/verify')
      .send({ phone, code, name: 'Rafael', acceptTerms: true })
      .expect(200);
  });

  it('logs in an existing user without asking for profile again', async () => {
    const { phone } = await signUp();
    const code = await requestCode(phone);
    const res = await request(http(app))
      .post('/v1/auth/otp/verify')
      .send({ phone, code })
      .expect(200);
    expect((res.body as Tokens).isNewUser).toBe(false);
  });

  it('rejects a wrong code and locks after the limit without leaking attempt counts', async () => {
    const phone = nextPhone();
    const code = await requestCode(phone);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const res = await request(http(app))
        .post('/v1/auth/otp/verify')
        .send({ phone, code: wrong })
        .expect(401);
      expect(errorOf(res)).toEqual({
        code: 'AUTH_INVALID_OTP',
        message: expect.any(String) as string,
      });
    }
    const locked = await request(http(app))
      .post('/v1/auth/otp/verify')
      .send({ phone, code, name: 'X Y', acceptTerms: true })
      .expect(401);
    expect(errorOf(locked).code).toBe('AUTH_OTP_EXPIRED');
  });

  it('parallel guesses cannot exceed the attempt limit', async () => {
    const phone = nextPhone();
    const code = await requestCode(phone);
    const guesses = Array.from({ length: 20 }, (_, i) =>
      String((Number(code) + 1 + i) % 1_000_000).padStart(6, '0'),
    );
    const results = await Promise.all(
      guesses.map((g) => request(http(app)).post('/v1/auth/otp/verify').send({ phone, code: g })),
    );
    const invalid = results.filter((r) => errorOf(r).code === 'AUTH_INVALID_OTP').length;
    expect(invalid).toBe(5);
    const otp = await app.get(PrismaService).db.otpChallenge.findFirstOrThrow({ where: { phone } });
    expect(otp.attempts).toBe(5);
  });

  it('parallel OTP requests for the same phone issue a single code', async () => {
    const phone = nextPhone();
    const res = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(http(app)).post('/v1/auth/otp/request').send({ phone }),
      ),
    );
    const accepted = res.filter((r) => r.status === 202).length;
    expect(accepted).toBeLessThanOrEqual(3);
    const pending = await app
      .get(PrismaService)
      .db.otpChallenge.count({ where: { phone, consumedAt: null } });
    expect(pending).toBe(1);
  });

  it('rejects expired codes', async () => {
    const phone = nextPhone();
    const code = await requestCode(phone);
    await app.get(PrismaService).db.otpChallenge.updateMany({
      where: { phone },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const res = await request(http(app))
      .post('/v1/auth/otp/verify')
      .send({ phone, code, name: 'X Y', acceptTerms: true })
      .expect(401);
    expect(errorOf(res).code).toBe('AUTH_OTP_EXPIRED');
  });

  it('only the newest code is valid and a code cannot be reused', async () => {
    const phone = nextPhone();
    const first = await requestCode(phone);
    const second = await requestCode(phone);
    if (first !== second) {
      await request(http(app))
        .post('/v1/auth/otp/verify')
        .send({ phone, code: first, name: 'X Y', acceptTerms: true })
        .expect(401);
    }
    await request(http(app))
      .post('/v1/auth/otp/verify')
      .send({ phone, code: second, name: 'X Y', acceptTerms: true })
      .expect(200);
    const reuse = await request(http(app))
      .post('/v1/auth/otp/verify')
      .send({ phone, code: second })
      .expect(401);
    expect(errorOf(reuse).code).toBe('AUTH_OTP_EXPIRED');
  });

  it('limits OTP requests per phone', async () => {
    const phone = nextPhone();
    for (let i = 0; i < 3; i++)
      await request(http(app)).post('/v1/auth/otp/request').send({ phone }).expect(202);
    const res = await request(http(app)).post('/v1/auth/otp/request').send({ phone }).expect(429);
    expect(errorOf(res).code).toBe('AUTH_OTP_RATE_LIMITED');
  });

  it('stores only hashes of OTP codes and refresh tokens', async () => {
    const { phone, refreshToken } = await signUp();
    const db = app.get(PrismaService).db;
    const otp = await db.otpChallenge.findFirstOrThrow({ where: { phone } });
    expect(otp.codeHash).toMatch(/^[0-9a-f]{64}$/);
    const sessions = await db.session.findMany({ where: { user: { phone } } });
    expect(sessions.every((s) => s.tokenHash !== refreshToken)).toBe(true);
  });

  it('refresh rotation never extends the absolute session lifetime', async () => {
    const t1 = await signUp();
    const db = app.get(PrismaService).db;
    const first = await db.session.findFirstOrThrow({ where: { user: { phone: t1.phone } } });
    await request(http(app))
      .post('/v1/auth/refresh')
      .send({ refreshToken: t1.refreshToken })
      .expect(200);
    const sessions = await db.session.findMany({ where: { family: first.family } });
    expect(sessions).toHaveLength(2);
    expect(new Set(sessions.map((x) => x.expiresAt.getTime())).size).toBe(1);
  });

  it('rotates refresh tokens', async () => {
    const t1 = await signUp();
    const r = await request(http(app))
      .post('/v1/auth/refresh')
      .send({ refreshToken: t1.refreshToken })
      .expect(200);
    const t2 = r.body as Tokens;
    expect(t2.refreshToken).not.toBe(t1.refreshToken);
    await request(http(app))
      .get('/v1/me')
      .set('Authorization', `Bearer ${t2.accessToken}`)
      .expect(200);
    await request(http(app))
      .post('/v1/auth/refresh')
      .send({ refreshToken: t2.refreshToken })
      .expect(200);
  });

  it('detects refresh token reuse and revokes the whole family', async () => {
    const t1 = await signUp();
    const t2 = (
      await request(http(app))
        .post('/v1/auth/refresh')
        .send({ refreshToken: t1.refreshToken })
        .expect(200)
    ).body as Tokens;
    const reuse = await request(http(app))
      .post('/v1/auth/refresh')
      .send({ refreshToken: t1.refreshToken })
      .expect(401);
    expect(errorOf(reuse).code).toBe('AUTH_REFRESH_REUSED');
    // The legitimate latest token is now revoked too.
    await request(http(app))
      .post('/v1/auth/refresh')
      .send({ refreshToken: t2.refreshToken })
      .expect(401);
  });

  it('logout revokes the session family', async () => {
    const t = await signUp();
    await request(http(app))
      .post('/v1/auth/logout')
      .set('Authorization', `Bearer ${t.accessToken}`)
      .expect(204);
    await request(http(app))
      .post('/v1/auth/refresh')
      .send({ refreshToken: t.refreshToken })
      .expect(401);
  });

  it('blocks suspended accounts on login and refresh', async () => {
    const t = await signUp();
    await app
      .get(PrismaService)
      .db.user.update({ where: { phone: t.phone }, data: { status: 'SUSPENDED' } });
    const r = await request(http(app))
      .post('/v1/auth/refresh')
      .send({ refreshToken: t.refreshToken })
      .expect(403);
    expect(errorOf(r).code).toBe('AUTH_ACCOUNT_BLOCKED');
    const code = await requestCode(t.phone);
    await request(http(app)).post('/v1/auth/otp/verify').send({ phone: t.phone, code }).expect(403);
  });
});
