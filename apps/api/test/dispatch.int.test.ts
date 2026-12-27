import {
  type DispatchOfferDto,
  type UrgentCallDto,
  type BookingDto,
  DISPATCH_WAVE_MS,
  type TrackingDto,
} from '@ajeita/shared';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DispatchService } from '../src/modules/dispatch/dispatch.service.js';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { TokenService } from '../src/modules/auth/token.service.js';
import {
  authAs,
  createApprovedPro,
  createTestApp,
  errorOf,
  http,
  northOf,
  resetDb,
} from './helpers.js';

const here = { lat: -23.5614, lng: -46.6559 };

describe('urgent dispatch (integration)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_DISABLED: 'true' });
  });
  beforeEach(async () => {
    await resetDb(app);
    const db = app.get(PrismaService).db;
    const group = await db.serviceGroup.create({ data: { slug: 'auto', name: 'Socorro' } });
    await db.serviceCategory.createMany({
      data: [
        {
          slug: 'borracheiro',
          name: 'Borracheiro',
          description: 'd',
          icon: 'Tire',
          groupId: group.id,
          mode: 'URGENT',
          startingPriceCents: 8000,
          urgentBaseCents: 8000,
          urgentPerKmCents: 250,
          lateCancelFeeCents: 2500,
        },
        {
          slug: 'guincho',
          name: 'Guincho',
          description: 'd',
          icon: 'Truck',
          groupId: group.id,
          mode: 'URGENT',
          startingPriceCents: 15000,
          urgentBaseCents: 15000,
          urgentPerKmCents: 400,
          lateCancelFeeCents: 4000,
        },
        {
          slug: 'jardinagem',
          name: 'Jardineiro',
          description: 'd',
          icon: 'Plant',
          groupId: group.id,
          startingPriceCents: 10000,
        },
      ],
    });
  });
  afterAll(async () => {
    await app.close();
  });

  const api = () => request(http(app));
  const db = () => app.get(PrismaService).db;
  const dispatch = () => app.get(DispatchService);

  async function pro(
    name: string,
    km: number,
    opts: { online?: boolean; categories?: string[] } = {},
  ) {
    const id = await createApprovedPro(app, {
      name,
      at: northOf(here, km),
      categories: opts.categories ?? ['borracheiro'],
    });
    const p = await db().professionalProfile.findUniqueOrThrow({ where: { id } });
    const session = await db().session.create({
      data: {
        userId: p.userId,
        family: crypto.randomUUID(),
        tokenHash: crypto.randomUUID(),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const auth = `Bearer ${app.get(TokenService).signAccess({ id: p.userId, roles: ['CLIENT', 'PROFESSIONAL'], sessionId: session.id })}`;
    if (opts.online !== false) {
      await api()
        .put('/v1/pro/presence')
        .set('Authorization', auth)
        .send({ online: true, location: northOf(here, km) })
        .expect(200);
    }
    return { id, userId: p.userId, auth };
  }

  async function call(auth: string, extra: Record<string, unknown> = {}) {
    const res = await api()
      .post('/v1/urgent')
      .set('Authorization', auth)
      .send({
        categorySlug: 'borracheiro',
        pickup: here,
        pickupLabel: 'Av. Paulista, 1000',
        method: 'PIX',
        ...extra,
      })
      .expect(201);
    return res.body as UrgentCallDto;
  }

  const offersOf = async (auth: string) =>
    (await api().get('/v1/pro/dispatch/offers').set('Authorization', auth).expect(200))
      .body as DispatchOfferDto[];

  async function age(id: string, ms: number) {
    // Moves the call back in time instead of sleeping.
    await db()
      .$executeRaw`UPDATE service_requests SET created_at = created_at - ${ms} * interval '1 millisecond',
      expires_at = expires_at - ${ms} * interval '1 millisecond' WHERE id = ${id}::uuid`;
    await dispatch().advance(id);
  }

  it('quotes a price range and counts who is online nearby', async () => {
    const c = await authAs(app);
    await pro('Perto', 2);
    await pro('Offline', 1, { online: false });
    const res = await api()
      .post('/v1/urgent/quote')
      .set('Authorization', c.auth)
      .send({ categorySlug: 'borracheiro', pickup: here })
      .expect(200);
    const q = res.body as {
      minCents: number;
      estimateCents: number;
      maxCents: number;
      onlineNearby: number;
      etaMin: number;
    };
    expect(q.onlineNearby).toBe(1);
    expect(q.minCents).toBeLessThan(q.estimateCents);
    expect(q.maxCents).toBeGreaterThan(q.estimateCents);
    expect(q.etaMin).toBeGreaterThan(5);
  });

  it('tow requires a destination and prices the trip', async () => {
    const c = await authAs(app);
    const no = await api()
      .post('/v1/urgent/quote')
      .set('Authorization', c.auth)
      .send({ categorySlug: 'guincho', pickup: here })
      .expect(400);
    expect(errorOf(no).code).toBe('DESTINATION_REQUIRED');
    const res = await api()
      .post('/v1/urgent/quote')
      .set('Authorization', c.auth)
      .send({ categorySlug: 'guincho', pickup: here, destination: northOf(here, 10) })
      .expect(200);
    expect((res.body as { pricedKm: number }).pricedKm).toBeCloseTo(13, 0);
    const same = await api()
      .post('/v1/urgent/quote')
      .set('Authorization', c.auth)
      .send({ categorySlug: 'guincho', pickup: here, destination: northOf(here, 0.1) })
      .expect(400);
    expect(errorOf(same).code).toBe('DESTINATION_TOO_CLOSE');
  });

  it('rejects scheduled-only categories', async () => {
    const c = await authAs(app);
    const res = await api()
      .post('/v1/urgent/quote')
      .set('Authorization', c.auth)
      .send({ categorySlug: 'jardinagem', pickup: here })
      .expect(400);
    expect(errorOf(res).code).toBe('CATEGORY_NOT_URGENT');
  });

  it('offers in waves: 3 km first, then wider every 30 s', async () => {
    const c = await authAs(app);
    const near = await pro('A', 2);
    const mid = await pro('B', 5);
    const far = await pro('C', 15);
    const tooFar = await pro('D', 30);
    const u = await call(c.auth);
    expect(u.status).toBe('SEARCHING');
    expect(u.radiusKm).toBe(3);
    expect(await offersOf(near.auth)).toHaveLength(1);
    expect(await offersOf(mid.auth)).toHaveLength(0);

    await age(u.id, DISPATCH_WAVE_MS);
    expect(await offersOf(mid.auth)).toHaveLength(1);
    expect(await offersOf(far.auth)).toHaveLength(0);
    await age(u.id, 2 * DISPATCH_WAVE_MS);
    expect(await offersOf(far.auth)).toHaveLength(1);
    expect(await offersOf(tooFar.auth)).toHaveLength(0);

    // Re-running a wave never offers twice.
    await dispatch().advance(u.id);
    expect(await db().dispatchOffer.count({ where: { requestId: u.id } })).toBe(3);
    const offer = (await offersOf(near.auth))[0];
    expect(offer?.professionalNetCents).toBeLessThan(offer?.estimateCents ?? 0);
  });

  it('first accept wins under concurrency; the booking starts paid', async () => {
    const c = await authAs(app);
    const pros = await Promise.all([pro('A', 1), pro('B', 1.5), pro('C', 2), pro('D', 2.5)]);
    const u = await call(c.auth);
    const offers = await Promise.all(pros.map((p) => offersOf(p.auth)));
    const results = await Promise.all(
      pros.map((p, i) =>
        api()
          .post(`/v1/pro/dispatch/offers/${offers[i]?.[0]?.id ?? ''}/accept`)
          .set('Authorization', p.auth),
      ),
    );
    const wins = results.filter((r) => r.status === 200);
    const losses = results.filter((r) => r.status === 409);
    expect(wins).toHaveLength(1);
    expect(losses).toHaveLength(3);
    for (const l of losses) expect(errorOf(l).code).toBe('DISPATCH_TAKEN');
    expect(await db().booking.count()).toBe(1);

    const after = (await api().get(`/v1/urgent/${u.id}`).set('Authorization', c.auth).expect(200))
      .body as UrgentCallDto;
    expect(after.status).toBe('ASSIGNED');
    const booking = (
      await api()
        .get(`/v1/bookings/${after.bookingId ?? ''}`)
        .set('Authorization', c.auth)
        .expect(200)
    ).body as BookingDto;
    expect(booking.mode).toBe('URGENT');
    expect(booking.status).toBe('CONFIRMED');
    expect(booking.price.serviceCents).toBe(u.quote.estimateCents);
    expect(booking.urgent?.pickupLabel).toBe('Av. Paulista, 1000');
    expect(await db().payment.count({ where: { bookingId: booking.id, status: 'CAPTURED' } })).toBe(
      1,
    );
    // Losers no longer see the call.
    for (const p of pros) expect(await offersOf(p.auth)).toHaveLength(0);
  });

  it('nobody accepts → expires after the last wave, nothing charged, client notified', async () => {
    const c = await authAs(app);
    const p = await pro('A', 2);
    const u = await call(c.auth);
    const offer = (await offersOf(p.auth))[0];
    await api()
      .post(`/v1/pro/dispatch/offers/${offer?.id ?? ''}/decline`)
      .set('Authorization', p.auth)
      .expect(204);
    expect(await offersOf(p.auth)).toHaveLength(0);
    await age(u.id, 4 * DISPATCH_WAVE_MS);
    const after = (await api().get(`/v1/urgent/${u.id}`).set('Authorization', c.auth).expect(200))
      .body as UrgentCallDto;
    expect(after.status).toBe('NO_PROFESSIONAL');
    expect(await db().payment.count()).toBe(0);
    expect(
      await db().notification.count({
        where: { userId: c.userId, type: 'URGENT_NO_PROFESSIONAL' },
      }),
    ).toBe(1);
    const late = await api()
      .post(`/v1/pro/dispatch/offers/${offer?.id ?? ''}/accept`)
      .set('Authorization', p.auth)
      .expect(409);
    expect(errorOf(late).code).toBe('OFFER_DECLINED');
  });

  it('client cancels free while searching; one active call at a time', async () => {
    const c = await authAs(app);
    const p = await pro('A', 2);
    const u = await call(c.auth);
    const dup = await api()
      .post('/v1/urgent')
      .set('Authorization', c.auth)
      .send({ categorySlug: 'borracheiro', pickup: here, pickupLabel: 'X', method: 'PIX' })
      .expect(409);
    expect(errorOf(dup).code).toBe('URGENT_ALREADY_ACTIVE');
    const res = await api()
      .post(`/v1/urgent/${u.id}/cancel`)
      .set('Authorization', c.auth)
      .expect(200);
    expect((res.body as UrgentCallDto).status).toBe('CANCELLED');
    expect(await offersOf(p.auth)).toHaveLength(0);
    await call(c.auth); // a new call is allowed again
  });

  it('late cancel of an accepted call uses the category fee', async () => {
    const c = await authAs(app);
    const p = await pro('A', 2);
    await call(c.auth);
    const offer = (await offersOf(p.auth))[0];
    const { bookingId } = (
      await api()
        .post(`/v1/pro/dispatch/offers/${offer?.id ?? ''}/accept`)
        .set('Authorization', p.auth)
        .expect(200)
    ).body as { bookingId: string };
    await db().booking.update({
      where: { id: bookingId },
      data: { acceptedAt: new Date(Date.now() - 3 * 60_000) },
    });
    const b = (
      await api().post(`/v1/bookings/${bookingId}/cancel`).set('Authorization', c.auth).expect(200)
    ).body as BookingDto;
    expect(b.cancellationFeeCents).toBe(2500);
  });

  it('presence: online needs location and an urgent category; stale positions get no offers', async () => {
    const garden = await pro('G', 1, { online: false, categories: ['jardinagem'] });
    const r = await api()
      .put('/v1/pro/presence')
      .set('Authorization', garden.auth)
      .send({ online: true, location: here })
      .expect(400);
    expect(errorOf(r).code).toBe('NO_URGENT_CATEGORY');
    const p = await pro('A', 1, { online: false });
    await api()
      .put('/v1/pro/presence')
      .set('Authorization', p.auth)
      .send({ online: true })
      .expect(400);
    const on = await api()
      .put('/v1/pro/presence')
      .set('Authorization', p.auth)
      .send({ online: true, location: here })
      .expect(200);
    expect((on.body as { online: boolean }).online).toBe(true);
    await db().professionalProfile.update({
      where: { id: p.id },
      data: { lastLocationAt: new Date(Date.now() - 10 * 60_000) },
    });
    const c = await authAs(app);
    await call(c.auth);
    expect(await offersOf(p.auth)).toHaveLength(0);
    const plain = await authAs(app);
    const forbidden = await api().get('/v1/pro/dispatch/offers').set('Authorization', plain.auth);
    expect([403]).toContain(forbidden.status);
  });

  it('a professional cannot accept another professional offer (IDOR)', async () => {
    const c = await authAs(app);
    const a = await pro('A', 1);
    const b = await pro('B', 1.2);
    await call(c.auth);
    const offerA = (await offersOf(a.auth))[0];
    const res = await api()
      .post(`/v1/pro/dispatch/offers/${offerA?.id ?? ''}/accept`)
      .set('Authorization', b.auth)
      .expect(404);
    expect(errorOf(res).code).toBe('OFFER_NOT_FOUND');
  });

  it('urgent calls never show up in the scheduled flows', async () => {
    const c = await authAs(app);
    const p = await pro('A', 1, { categories: ['borracheiro'] });
    const u = await call(c.auth);
    const opps = (await api().get('/v1/pro/opportunities').set('Authorization', p.auth).expect(200))
      .body as unknown[];
    expect(opps).toHaveLength(0);
    const mine = (await api().get('/v1/requests').set('Authorization', c.auth).expect(200))
      .body as unknown[];
    expect(mine).toHaveLength(0);
    await api().get(`/v1/requests/${u.id}`).set('Authorization', c.auth).expect(404);
    await api().post(`/v1/requests/${u.id}/cancel`).set('Authorization', c.auth).expect(404);
  });

  // ───── After the accept: live position and final price (DEC-035) ─────

  async function accepted() {
    const c = await authAs(app);
    const p = await pro('A', 3);
    const u = await call(c.auth);
    const offer = (await offersOf(p.auth))[0];
    const { bookingId } = (
      await api()
        .post(`/v1/pro/dispatch/offers/${offer?.id ?? ''}/accept`)
        .set('Authorization', p.auth)
        .expect(200)
    ).body as { bookingId: string };
    return { c, p, u, bookingId };
  }
  const bookingOf = async (auth: string, id: string) =>
    (await api().get(`/v1/bookings/${id}`).set('Authorization', auth).expect(200))
      .body as BookingDto;
  const status = (auth: string, id: string, to: string) =>
    api().post(`/v1/bookings/${id}/status`).set('Authorization', auth).send({ to });

  it('shares the professional position only while heading out', async () => {
    const { c, p, bookingId } = await accepted();
    const track = async () =>
      (
        await api()
          .get(`/v1/bookings/${bookingId}/tracking`)
          .set('Authorization', c.auth)
          .expect(200)
      ).body as TrackingDto;
    expect((await track()).sharing).toBe(false);

    await api()
      .put(`/v1/bookings/${bookingId}/location`)
      .set('Authorization', p.auth)
      .send(northOf(here, 3))
      .expect(204);
    const t1 = await track();
    expect(t1.sharing).toBe(true);
    expect(t1.distanceM).toBeGreaterThan(2900);
    expect(t1.progress).toBe(0);
    expect(t1.target?.lat).toBeCloseTo(here.lat, 4);

    await status(p.auth, bookingId, 'EN_ROUTE').expect(200);
    await api()
      .put(`/v1/bookings/${bookingId}/location`)
      .set('Authorization', p.auth)
      .send(northOf(here, 1))
      .expect(204);
    const t2 = await track();
    expect(t2.progress).toBeGreaterThan(0.6);
    expect(t2.etaMin).toBeLessThan(t1.etaMin ?? 0);

    // Only the booking's professional sends; strangers get 404.
    await api()
      .put(`/v1/bookings/${bookingId}/location`)
      .set('Authorization', c.auth)
      .send(here)
      .expect(404);
    const stranger = await authAs(app);
    await api()
      .get(`/v1/bookings/${bookingId}/tracking`)
      .set('Authorization', stranger.auth)
      .expect(404);

    // Arrived: sharing stops and the stored position is wiped.
    await status(p.auth, bookingId, 'IN_PROGRESS').expect(200);
    expect((await track()).position).toBeNull();
    const off = await api()
      .put(`/v1/bookings/${bookingId}/location`)
      .set('Authorization', p.auth)
      .send(here)
      .expect(409);
    expect(errorOf(off).code).toBe('TRACKING_OFF');
    const raw = await db().$queryRaw<
      Array<{ has: boolean }>
    >`SELECT pro_location IS NOT NULL AS has FROM bookings WHERE id = ${bookingId}::uuid`;
    expect(raw[0]?.has).toBe(false);
  });

  it('hides a stale position', async () => {
    const { c, p, bookingId } = await accepted();
    await api()
      .put(`/v1/bookings/${bookingId}/location`)
      .set('Authorization', p.auth)
      .send(northOf(here, 2))
      .expect(204);
    await db().booking.update({
      where: { id: bookingId },
      data: { proLocationAt: new Date(Date.now() - 3 * 60_000) },
    });
    const t = (
      await api().get(`/v1/bookings/${bookingId}/tracking`).set('Authorization', c.auth).expect(200)
    ).body as TrackingDto;
    expect(t.sharing).toBe(false);
    expect(t.position).toBeNull();
  });

  it('final price under the cap applies directly and refunds the difference', async () => {
    const { c, p, bookingId } = await accepted();
    await status(p.auth, bookingId, 'IN_PROGRESS').expect(200);
    const before = await bookingOf(p.auth, bookingId);
    expect(before.allowedActions).toContain('SET_FINAL_PRICE');
    const lower = before.price.serviceCents - 1000;
    const after = (
      await api()
        .post(`/v1/bookings/${bookingId}/final-price`)
        .set('Authorization', p.auth)
        .send({ priceCents: lower })
        .expect(200)
    ).body as BookingDto;
    expect(after.price.serviceCents).toBe(lower);
    expect(after.allowedActions).not.toContain('SET_FINAL_PRICE');
    const pay = await db().payment.findFirstOrThrow({
      where: { bookingId, idempotencyKey: { endsWith: ':capture' } },
    });
    expect(pay.refundedCents).toBe(before.price.totalCents - after.price.totalCents);
    const again = await api()
      .post(`/v1/bookings/${bookingId}/final-price`)
      .set('Authorization', p.auth)
      .send({ priceCents: lower })
      .expect(409);
    expect(errorOf(again).code).toBe('FINAL_PRICE_ALREADY_SET');
    expect((await bookingOf(c.auth, bookingId)).price.serviceCents).toBe(lower);
  });

  it('above the cap needs a reason and the client approval; finishing waits for it', async () => {
    const { c, p, bookingId } = await accepted();
    await status(p.auth, bookingId, 'IN_PROGRESS').expect(200);
    const b = await bookingOf(p.auth, bookingId);
    const cap = b.urgent?.capCents ?? 0;
    expect(cap).toBeGreaterThan(b.price.serviceCents);
    const tooHigh = await api()
      .post(`/v1/bookings/${bookingId}/final-price`)
      .set('Authorization', p.auth)
      .send({ priceCents: cap * 2 })
      .expect(400);
    expect(errorOf(tooHigh).code).toBe('FINAL_PRICE_TOO_HIGH');
    const proposed = cap + Math.floor(cap * 0.05);
    const noReason = await api()
      .post(`/v1/bookings/${bookingId}/final-price`)
      .set('Authorization', p.auth)
      .send({ priceCents: proposed })
      .expect(400);
    expect(errorOf(noReason).code).toBe('FINAL_PRICE_REASON_REQUIRED');
    await api()
      .post(`/v1/bookings/${bookingId}/final-price`)
      .set('Authorization', p.auth)
      .send({ priceCents: proposed, reason: 'Câmara de ar precisou ser trocada' })
      .expect(200);

    const pending = await status(p.auth, bookingId, 'AWAITING_CONFIRMATION').expect(409);
    expect(errorOf(pending).code).toBe('PRICE_APPROVAL_PENDING');
    const seen = await bookingOf(c.auth, bookingId);
    expect(seen.allowedActions).toContain('ANSWER_PRICE');
    expect(seen.urgent?.priceChange).toEqual({
      proposedCents: proposed,
      reason: 'Câmara de ar precisou ser trocada',
    });
    expect(
      await db().notification.count({
        where: { userId: c.userId, type: 'PRICE_APPROVAL_REQUESTED' },
      }),
    ).toBe(1);

    // Two taps at once: answered once.
    const answers = await Promise.all(
      [1, 2].map(() =>
        api()
          .post(`/v1/bookings/${bookingId}/final-price/answer`)
          .set('Authorization', c.auth)
          .send({ approve: true }),
      ),
    );
    expect(answers.map((r) => r.status).sort()).toEqual([200, 409]);
    const done = await bookingOf(c.auth, bookingId);
    expect(done.price.serviceCents).toBe(proposed);
    const extra = await db().payment.findFirstOrThrow({
      where: { bookingId, idempotencyKey: { endsWith: ':adjust' } },
    });
    expect(extra.amountCents).toBe(done.price.totalCents - b.price.totalCents);
    await status(p.auth, bookingId, 'AWAITING_CONFIRMATION').expect(200);
  });

  it('a rejected increase keeps the agreed maximum; the professional cannot answer', async () => {
    const { c, p, bookingId } = await accepted();
    await status(p.auth, bookingId, 'IN_PROGRESS').expect(200);
    const cap = (await bookingOf(p.auth, bookingId)).urgent?.capCents ?? 0;
    await api()
      .post(`/v1/bookings/${bookingId}/final-price`)
      .set('Authorization', p.auth)
      .send({ priceCents: cap + 500, reason: 'Peça extra' })
      .expect(200);
    await api()
      .post(`/v1/bookings/${bookingId}/final-price/answer`)
      .set('Authorization', p.auth)
      .send({ approve: true })
      .expect(404);
    const b = (
      await api()
        .post(`/v1/bookings/${bookingId}/final-price/answer`)
        .set('Authorization', c.auth)
        .send({ approve: false })
        .expect(200)
    ).body as BookingDto;
    expect(b.price.serviceCents).toBe(cap);
    expect(b.urgent?.priceChange).toBeNull();
    expect(
      await db().notification.count({
        where: { userId: p.userId, type: 'PRICE_APPROVAL_ANSWERED' },
      }),
    ).toBe(1);
  });

  it('final price only during the service', async () => {
    const { p, bookingId } = await accepted();
    const r = await api()
      .post(`/v1/bookings/${bookingId}/final-price`)
      .set('Authorization', p.auth)
      .send({ priceCents: 5000 })
      .expect(409);
    expect(errorOf(r).code).toBe('FINAL_PRICE_NOT_NOW');
  });
});
