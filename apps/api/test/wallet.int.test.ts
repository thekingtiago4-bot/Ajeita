import {
  type BookingDto,
  calculatePrice,
  type EarningsDto,
  PAYOUT_HOLD_MS,
  REAUTH_HEADER,
  type SavedCardDto,
} from '@ajeita/shared';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TokenService } from '../src/modules/auth/token.service.js';
import { BookingsService } from '../src/modules/orders/bookings.service.js';
import { FakePaymentProvider } from '../src/modules/payments/fake-payment.provider.js';
import { PayoutsService } from '../src/modules/payments/payouts.service.js';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { FakeSmsProvider } from '../src/modules/sms/sms.provider.js';
import {
  authAs,
  createApprovedPro,
  createTestApp,
  errorOf,
  http,
  northOf,
  resetDb,
  seedCategories,
} from './helpers.js';

const home = { lat: -23.5614, lng: -46.6559 };
const DAY = 86_400_000;
const APPROVED = 'tok_test_visa_4242_approved';
const DECLINED = 'tok_test_visa_0002_declined';
const PRICE = calculatePrice(15000);
const CPF = '52998224725';

describe('wallet: saved cards, step-up OTP, earnings and payouts (integration, DEC-039)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_DISABLED: 'true' });
  });
  beforeEach(async () => {
    await resetDb(app);
    await seedCategories(app);
    fake().failPayouts = false;
  });
  afterAll(async () => {
    await app.close();
  });

  const api = () => request(http(app));
  const db = () => app.get(PrismaService).db;
  const fake = () => app.get(FakePaymentProvider);

  /** Step-up: SMS code to the account's phone → 5-minute proof. */
  async function reauth(auth: string, userId: string): Promise<string> {
    await api().post('/v1/auth/reauth/request').set('Authorization', auth).expect(202);
    const { phone } = await db().user.findUniqueOrThrow({ where: { id: userId } });
    const code = app.get(FakeSmsProvider).lastCodeFor(phone)!;
    const res = await api()
      .post('/v1/auth/reauth/verify')
      .set('Authorization', auth)
      .send({ code })
      .expect(200);
    return (res.body as { reauthToken: string }).reauthToken;
  }

  async function proUserId(proId: string) {
    return (await db().professionalProfile.findUniqueOrThrow({ where: { id: proId } })).userId;
  }

  async function ledgerBalanced(): Promise<boolean> {
    const bad = await db().$queryRaw<Array<{ n: bigint }>>`
      SELECT count(*) AS n FROM (
        SELECT transaction_id FROM ledger_entries GROUP BY transaction_id
        HAVING sum(CASE WHEN direction = 'DEBIT' THEN amount_cents ELSE -amount_cents END) <> 0
      ) t`;
    return Number(bad[0]!.n) === 0;
  }

  async function setup(startInMs = 2 * DAY) {
    const proId = await createApprovedPro(app, {
      name: 'Ana Jardins',
      at: northOf(home, 2),
      categories: ['jardinagem'],
      packagePriceCents: 15000,
    });
    const profile = await db().professionalProfile.findUniqueOrThrow({ where: { id: proId } });
    const session = await db().session.create({
      data: {
        userId: profile.userId,
        family: crypto.randomUUID(),
        tokenHash: crypto.randomUUID(),
        expiresAt: new Date(Date.now() + DAY),
      },
    });
    const proAuth = `Bearer ${app.get(TokenService).signAccess({
      id: profile.userId,
      roles: ['CLIENT', 'PROFESSIONAL'],
      sessionId: session.id,
    })}`;
    const pkg = await db().servicePackage.findFirstOrThrow({ where: { professionalId: proId } });
    const c = await authAs(app);
    const addr = await api()
      .post('/v1/me/addresses')
      .set('Authorization', c.auth)
      .send({
        zip: '01310100',
        street: 'Av. Paulista',
        number: '1000',
        district: 'Bela Vista',
        city: 'São Paulo',
        state: 'SP',
        location: home,
      })
      .expect(201);
    const start = new Date(Date.now() + startInMs);
    const bookingId = await db().$transaction((tx) =>
      app.get(BookingsService).insertBooking(tx, {
        clientId: c.userId,
        professionalId: proId,
        categoryId: pkg.categoryId,
        requestId: null,
        proposalId: null,
        packageId: pkg.id,
        addressId: (addr.body as { id: string }).id,
        locationFromRequest: false,
        scheduledStart: start,
        serviceCents: 15000,
        proPlan: false,
      }),
    );
    const post = (auth: string, path: string, body: object = {}) =>
      api().post(`/v1/bookings/${bookingId}${path}`).set('Authorization', auth).send(body);
    const get = async (auth = c.auth) =>
      (await api().get(`/v1/bookings/${bookingId}`).set('Authorization', auth).expect(200))
        .body as BookingDto;
    return { c, proId, proAuth, bookingId, post, get };
  }

  async function completed() {
    const j = await setup();
    await j.post(j.c.auth, '/pay', { method: 'CARD', cardToken: APPROVED }).expect(200);
    for (const to of ['EN_ROUTE', 'IN_PROGRESS', 'AWAITING_CONFIRMATION'])
      await j.post(j.proAuth, '/status', { to }).expect(200);
    await j.post(j.c.auth, '/confirm').expect(200);
    return { ...j, proUser: await proUserId(j.proId) };
  }

  it('step-up OTP: required, bound to the session, single-use code, not valid for login', async () => {
    const j = await setup();
    const body = { pixKeyType: 'CPF', pixKey: CPF, holderName: 'Ana Jardins' };
    let res = await api()
      .put('/v1/pro/payout-account')
      .set('Authorization', j.proAuth)
      .send(body)
      .expect(403);
    expect(errorOf(res).code).toBe('AUTH_REAUTH_REQUIRED');

    await api().post('/v1/auth/reauth/request').set('Authorization', j.proAuth).expect(202);
    res = await api()
      .post('/v1/auth/reauth/verify')
      .set('Authorization', j.proAuth)
      .send({ code: '000000' });
    expect(errorOf(res).code).toMatch(/AUTH_INVALID_OTP|AUTH_OTP_EXPIRED/);

    const proUser = await proUserId(j.proId);
    const { phone } = await db().user.findUniqueOrThrow({ where: { id: proUser } });
    const code = app.get(FakeSmsProvider).lastCodeFor(phone)!;
    const token = (
      (
        await api()
          .post('/v1/auth/reauth/verify')
          .set('Authorization', j.proAuth)
          .send({ code })
          .expect(200)
      ).body as { reauthToken: string }
    ).reauthToken;
    // Asking again right away hits the same SMS cooldown as login.
    await api().post('/v1/auth/reauth/request').set('Authorization', j.proAuth).expect(429);
    // The reauth code cannot be replayed, and cannot log anyone in.
    await api()
      .post('/v1/auth/reauth/verify')
      .set('Authorization', j.proAuth)
      .send({ code })
      .expect(422);
    res = await api().post('/v1/auth/otp/verify').send({ phone, code }).expect(401);
    expect(errorOf(res).code).toBe('AUTH_OTP_EXPIRED');

    // A proof from the client's session does not work for the professional's request.
    const other = await reauth(j.c.auth, j.c.userId);
    await api()
      .put('/v1/pro/payout-account')
      .set('Authorization', j.proAuth)
      .set(REAUTH_HEADER, other)
      .send(body)
      .expect(403);
    await api()
      .put('/v1/pro/payout-account')
      .set('Authorization', j.proAuth)
      .set(REAUTH_HEADER, token)
      .send(body)
      .expect(200);
  });

  it('Pix key: validated by type, stored only masked (the full key stays with the provider)', async () => {
    const j = await setup();
    const proUser = await proUserId(j.proId);
    const token = await reauth(j.proAuth, proUser);
    const put = (b: object) =>
      api()
        .put('/v1/pro/payout-account')
        .set('Authorization', j.proAuth)
        .set(REAUTH_HEADER, token)
        .send(b);
    await put({ pixKeyType: 'CPF', pixKey: 'ana@exemplo.com', holderName: 'Ana Jardins' }).expect(
      400,
    );
    const res = await put({
      pixKeyType: 'CPF',
      pixKey: '529.982.247-25',
      holderName: 'Ana Jardins',
    }).expect(200);
    expect(res.body).toMatchObject({ pixKeyType: 'CPF', pixKeyMasked: '***.982.247-**' });
    const row = await db().$queryRaw<
      Array<{ t: string }>
    >`SELECT row_to_json(p)::text AS t FROM payout_accounts p`;
    expect(row[0]!.t).not.toContain(CPF);
    // A client without a professional profile has no earnings.
    await api().get('/v1/pro/earnings').set('Authorization', j.c.auth).expect(404);
  });

  it('saved card: saved only after an approved charge, reused by id, private to its owner', async () => {
    const j = await setup();
    // Declined card + "save": nothing saved.
    await j
      .post(j.c.auth, '/pay', {
        method: 'CARD',
        cardToken: DECLINED,
        saveCard: { expMonth: 12, expYear: 2031 },
      })
      .expect(402);
    let cards = (await api().get('/v1/me/cards').set('Authorization', j.c.auth).expect(200))
      .body as SavedCardDto[];
    expect(cards).toHaveLength(0);
    await j
      .post(j.c.auth, '/pay', {
        method: 'CARD',
        cardToken: APPROVED,
        saveCard: { expMonth: 12, expYear: 2031 },
      })
      .expect(200);
    cards = (await api().get('/v1/me/cards').set('Authorization', j.c.auth).expect(200))
      .body as SavedCardDto[];
    expect(cards).toEqual([
      expect.objectContaining({ brand: 'visa', last4: '4242', expMonth: 12, expYear: 2031 }),
    ]);
    expect(JSON.stringify(cards)).not.toContain('tok_');

    // Second booking paid with the saved card.
    const j2 = await setup(3 * DAY);
    const res = await api()
      .post(`/v1/bookings/${j2.bookingId}/pay`)
      .set('Authorization', j2.c.auth)
      .send({ method: 'CARD', savedCardId: cards[0]!.id });
    // j2 is another client: someone else's card id is "not found".
    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe('CARD_NOT_FOUND');

    const j3 = await setup(3 * DAY);
    await db().booking.update({ where: { id: j3.bookingId }, data: { clientId: j.c.userId } });
    const b = (
      await api()
        .post(`/v1/bookings/${j3.bookingId}/pay`)
        .set('Authorization', j.c.auth)
        .send({ method: 'CARD', savedCardId: cards[0]!.id })
        .expect(200)
    ).body as BookingDto;
    expect(b.status).toBe('CONFIRMED');

    // Expired card → clear message; removing → gone.
    await db().savedCard.update({
      where: { id: cards[0]!.id },
      data: { expYear: 2024, expMonth: 1 },
    });
    const j4 = await setup(4 * DAY);
    await db().booking.update({ where: { id: j4.bookingId }, data: { clientId: j.c.userId } });
    const exp = await api()
      .post(`/v1/bookings/${j4.bookingId}/pay`)
      .set('Authorization', j.c.auth)
      .send({ method: 'CARD', savedCardId: cards[0]!.id })
      .expect(422);
    expect(errorOf(exp).code).toBe('CARD_EXPIRED');
    await api().delete(`/v1/me/cards/${cards[0]!.id}`).set('Authorization', j2.c.auth).expect(404);
    await api().delete(`/v1/me/cards/${cards[0]!.id}`).set('Authorization', j.c.auth).expect(204);

    // Adding a card outside a payment needs the step-up proof.
    await api()
      .post('/v1/me/cards')
      .set('Authorization', j.c.auth)
      .send({ cardToken: APPROVED, expMonth: 1, expYear: 2030 })
      .expect(403);
    const token = await reauth(j.c.auth, j.c.userId);
    await api()
      .post('/v1/me/cards')
      .set('Authorization', j.c.auth)
      .set(REAUTH_HEADER, token)
      .send({ cardToken: APPROVED, expMonth: 1, expYear: 2030 })
      .expect(201);
  });

  it('earnings and payout: D+2, minimum, single debit under concurrency, ledger balanced', async () => {
    const j = await completed();
    const payouts = app.get(PayoutsService);
    let e = (await api().get('/v1/pro/earnings').set('Authorization', j.proAuth).expect(200))
      .body as EarningsDto;
    expect(e).toMatchObject({
      availableCents: 0,
      pendingCents: PRICE.professionalNetCents,
      inEscrowCents: 0,
      payoutAccount: null,
    });
    expect(e.entries[0]).toMatchObject({
      kind: 'RELEASE',
      amountCents: PRICE.professionalNetCents,
    });

    const token = await reauth(j.proAuth, j.proUser);
    const post = (b: object) =>
      api()
        .post('/v1/pro/payouts')
        .set('Authorization', j.proAuth)
        .set(REAUTH_HEADER, token)
        .send(b);
    let res = await post({}).expect(409);
    expect(errorOf(res).code).toBe('PAYOUT_ACCOUNT_REQUIRED');
    await api()
      .put('/v1/pro/payout-account')
      .set('Authorization', j.proAuth)
      .set(REAUTH_HEADER, token)
      .send({ pixKeyType: 'EMAIL', pixKey: 'ana@exemplo.com', holderName: 'Ana Jardins' })
      .expect(200);
    res = await post({}).expect(422); // nothing available yet (D+2)
    expect(errorOf(res).code).toBe('PAYOUT_BELOW_MINIMUM');

    const later = new Date(Date.now() + PAYOUT_HOLD_MS + 60_000);
    e = await payouts.earnings(j.proUser, later);
    expect(e.availableCents).toBe(PRICE.professionalNetCents);
    await expect(
      payouts.requestPayout(j.proUser, e.availableCents + 1, later),
    ).rejects.toMatchObject({ code: 'PAYOUT_INSUFFICIENT_BALANCE' });
    await expect(payouts.requestPayout(j.proUser, 1999, later)).rejects.toMatchObject({
      code: 'PAYOUT_BELOW_MINIMUM',
    });

    // Two taps at once: exactly one payout.
    const both = await Promise.allSettled([
      payouts.requestPayout(j.proUser, undefined, later),
      payouts.requestPayout(j.proUser, undefined, later),
    ]);
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(fake().payouts).toHaveLength(1);
    e = await payouts.earnings(j.proUser, later);
    expect(e).toMatchObject({
      availableCents: 0,
      pendingCents: 0,
      paidOutCents: PRICE.professionalNetCents,
    });
    expect(e.payouts[0]).toMatchObject({ status: 'PAID', pixKeyMasked: 'an***@exemplo.com' });
    expect(e.entries[0]).toMatchObject({
      kind: 'PAYOUT',
      amountCents: -PRICE.professionalNetCents,
    });
    expect(await ledgerBalanced()).toBe(true);
    const out = await db().ledgerEntry.findMany({ where: { account: 'PAYOUTS' } });
    expect(out.every((l) => l.payoutId)).toBe(true);
  });

  it('refused payout: marked failed and the money is back in the balance at once', async () => {
    const j = await completed();
    const payouts = app.get(PayoutsService);
    const token = await reauth(j.proAuth, j.proUser);
    await api()
      .put('/v1/pro/payout-account')
      .set('Authorization', j.proAuth)
      .set(REAUTH_HEADER, token)
      .send({ pixKeyType: 'PHONE', pixKey: '(11) 98765-4321', holderName: 'Ana Jardins' })
      .expect(200);
    const later = new Date(Date.now() + PAYOUT_HOLD_MS + 60_000);
    fake().failPayouts = true;
    await expect(payouts.requestPayout(j.proUser, undefined, later)).rejects.toMatchObject({
      code: 'PAYOUT_FAILED',
    });
    const e = await payouts.earnings(j.proUser, later);
    expect(e.availableCents).toBe(PRICE.professionalNetCents);
    expect(e.payouts[0]).toMatchObject({ status: 'FAILED' });
    expect(e.entries.map((x) => x.kind).slice(0, 2)).toEqual(['PAYOUT_REVERSED', 'PAYOUT']);
    // Second failure handling is a no-op (no double credit).
    await payouts.fail(e.payouts[0]!.id, j.proId, 'AGAIN');
    expect((await payouts.earnings(j.proUser, later)).availableCents).toBe(
      PRICE.professionalNetCents,
    );
    expect(await ledgerBalanced()).toBe(true);
  });

  it('sweeper: money is released 48 h after delivery even if nobody opens the booking', async () => {
    const j = await setup();
    await j.post(j.c.auth, '/pay', { method: 'CARD', cardToken: APPROVED }).expect(200);
    for (const to of ['EN_ROUTE', 'IN_PROGRESS', 'AWAITING_CONFIRMATION'])
      await j.post(j.proAuth, '/status', { to }).expect(200);
    const proUser = await proUserId(j.proId);
    let e = await app.get(PayoutsService).earnings(proUser);
    expect(e.inEscrowCents).toBe(PRICE.professionalNetCents);
    expect(await app.get(BookingsService).sweepDue()).toBe(0);
    await db().booking.update({
      where: { id: j.bookingId },
      data: { deliveredAt: new Date(Date.now() - 49 * 3_600_000) },
    });
    expect(await app.get(BookingsService).sweepDue()).toBe(1);
    const b = await db().booking.findUniqueOrThrow({ where: { id: j.bookingId } });
    expect(b.status).toBe('COMPLETED');
    e = await app.get(PayoutsService).earnings(proUser);
    expect(e).toMatchObject({ inEscrowCents: 0, pendingCents: PRICE.professionalNetCents });
    expect(await app.get(BookingsService).sweepDue()).toBe(0);
  });
});
