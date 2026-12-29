import { type BookingDto, type RecurringPlanDto } from '@ajeita/shared';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BookingsService } from '../src/modules/orders/bookings.service.js';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { RecurringService } from '../src/modules/recurring/recurring.service.js';
import { TokenService } from '../src/modules/auth/token.service.js';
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

describe('recurring plans (integration, DEC-036)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_DISABLED: 'true' });
  });
  beforeEach(async () => {
    await resetDb(app);
    await seedCategories(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const api = () => request(http(app));
  const db = () => app.get(PrismaService).db;
  const plans = () => app.get(RecurringService);

  async function pro(name = 'Ana Jardins') {
    const id = await createApprovedPro(app, {
      name,
      at: northOf(home, 2),
      categories: ['jardinagem'],
      packagePriceCents: 15000,
    });
    const p = await db().professionalProfile.findUniqueOrThrow({ where: { id } });
    const session = await db().session.create({
      data: {
        userId: p.userId,
        family: crypto.randomUUID(),
        tokenHash: crypto.randomUUID(),
        expiresAt: new Date(Date.now() + DAY),
      },
    });
    const token = app
      .get(TokenService)
      .signAccess({ id: p.userId, roles: ['CLIENT', 'PROFESSIONAL'], sessionId: session.id });
    const pkg = await db().servicePackage.findFirstOrThrow({ where: { professionalId: id } });
    return {
      id,
      userId: p.userId,
      auth: `Bearer ${token}`,
      packageId: pkg.id,
      categoryId: pkg.categoryId,
    };
  }

  async function client() {
    const c = await authAs(app);
    const res = await api()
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
    return { ...c, addressId: (res.body as { id: string }).id };
  }

  /** A whole-hour start `days` from now (negative = past). */
  const at = (days: number) => {
    const d = new Date(Date.now() + days * DAY);
    d.setUTCMinutes(0, 0, 0);
    return d;
  };

  /** Inserts a booking for the pro's package; `completed` marks it done (as after the normal flow). */
  async function booking(
    c: { userId: string; addressId: string },
    p: Awaited<ReturnType<typeof pro>>,
    start: Date,
    completed = true,
  ): Promise<string> {
    const id = await db().$transaction((tx) =>
      app.get(BookingsService).insertBooking(tx, {
        clientId: c.userId,
        professionalId: p.id,
        categoryId: p.categoryId,
        requestId: null,
        proposalId: null,
        packageId: p.packageId,
        addressId: c.addressId,
        locationFromRequest: false,
        scheduledStart: start,
        serviceCents: 15000,
        proPlan: false,
      }),
    );
    if (completed)
      await db().booking.update({
        where: { id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
    return id;
  }

  async function weeklyPlan() {
    const c = await client();
    const p = await pro();
    const source = await booking(c, p, at(-3));
    const res = await api()
      .post('/v1/recurring-plans')
      .set('Authorization', c.auth)
      .send({ bookingId: source, frequency: 'WEEKLY' })
      .expect(201);
    return { c, p, source, plan: res.body as RecurringPlanDto };
  }

  const occurrences = (planId: string) =>
    db().booking.findMany({
      where: { recurringPlanId: planId },
      orderBy: { scheduledStart: 'asc' },
      select: { id: true, status: true, scheduledStart: true, cancelledBy: true },
    });

  it('a completed booking becomes a weekly plan that books the next 2 weeks', async () => {
    const c = await client();
    const p = await pro();
    const source = await booking(c, p, at(-3));
    const before = (
      await api().get(`/v1/bookings/${source}`).set('Authorization', c.auth).expect(200)
    ).body as BookingDto;
    expect(before.canMakeRecurring).toBe(true);

    const plan = (
      await api()
        .post('/v1/recurring-plans')
        .set('Authorization', c.auth)
        .send({ bookingId: source, frequency: 'WEEKLY' })
        .expect(201)
    ).body as RecurringPlanDto;
    expect(plan.status).toBe('ACTIVE');
    expect(plan.label).toMatch(/^Toda semana · /);
    expect(plan.price).toEqual({ serviceCents: 15000, totalCents: expect.any(Number) as number });
    expect(plan.allowedActions).toEqual(['PAUSE', 'CANCEL']);

    const occ = await occurrences(plan.id);
    expect(occ.map((o) => o.scheduledStart?.getTime())).toEqual([
      at(-3).getTime() + 7 * DAY,
      at(-3).getTime() + 14 * DAY,
    ]);
    expect(occ.every((o) => o.status === 'PENDING_PAYMENT')).toBe(true);
    expect(plan.upcoming.slice(0, 2).map((u) => u.state)).toEqual(['BOOKED', 'BOOKED']);
    expect(plan.upcoming[2]?.state).toBe('PLANNED');

    // Each occurrence is an ordinary booking that points back to the plan.
    const b = (
      await api()
        .get(`/v1/bookings/${occ[0]?.id ?? ''}`)
        .set('Authorization', c.auth)
        .expect(200)
    ).body as BookingDto;
    expect(b.recurring).toEqual({ planId: plan.id, label: plan.label });
    expect(b.allowedActions).toContain('PAY');
    expect(b.title).toBe('Pacote');
    expect(
      await db().notification.count({
        where: { userId: c.userId, type: 'RECURRING_OCCURRENCE_CREATED' },
      }),
    ).toBe(2);
    expect(
      await db().notification.count({
        where: { userId: p.userId, type: 'RECURRING_PLAN_CREATED' },
      }),
    ).toBe(1);

    // Idempotent, also under concurrency; a week later one more date appears.
    const runs = await Promise.all([1, 2, 3].map(() => plans().generate(plan.id)));
    expect(runs).toEqual([0, 0, 0]);
    expect(await plans().generate(plan.id, new Date(Date.now() + 7 * DAY))).toBe(1);
    expect(await occurrences(plan.id)).toHaveLength(3);

    const after = (
      await api().get(`/v1/bookings/${source}`).set('Authorization', c.auth).expect(200)
    ).body as BookingDto;
    expect(after.canMakeRecurring).toBe(false);
    const again = await api()
      .post('/v1/recurring-plans')
      .set('Authorization', c.auth)
      .send({ bookingId: source, frequency: 'MONTHLY' })
      .expect(409);
    expect(errorOf(again).code).toBe('PLAN_ALREADY_EXISTS');
  });

  it('only completed scheduled bookings of the client; strangers see 404', async () => {
    const c = await client();
    const p = await pro();
    const open = await booking(c, p, at(2), false);
    const r = await api()
      .post('/v1/recurring-plans')
      .set('Authorization', c.auth)
      .send({ bookingId: open, frequency: 'WEEKLY' })
      .expect(409);
    expect(errorOf(r).code).toBe('PLAN_NOT_ALLOWED');
    const other = await client();
    const done = await booking(c, p, at(-1));
    await api()
      .post('/v1/recurring-plans')
      .set('Authorization', other.auth)
      .send({ bookingId: done, frequency: 'WEEKLY' })
      .expect(404);

    const { plan } = await weeklyPlan();
    await api().get(`/v1/recurring-plans/${plan.id}`).set('Authorization', other.auth).expect(404);
    await api()
      .post(`/v1/recurring-plans/${plan.id}/pause`)
      .set('Authorization', other.auth)
      .expect(404);
  });

  it('the professional sees the plan without the street, and only ends or declines', async () => {
    const { p, plan } = await weeklyPlan();
    const seen = (
      await api().get(`/v1/recurring-plans/${plan.id}`).set('Authorization', p.auth).expect(200)
    ).body as RecurringPlanDto;
    expect(seen.viewerRole).toBe('PROFESSIONAL');
    expect(seen.addressLabel).toBeNull();
    expect(seen.district).toBe('Bela Vista');
    expect(seen.allowedActions).toEqual(['END']);
    await api()
      .post(`/v1/recurring-plans/${plan.id}/pause`)
      .set('Authorization', p.auth)
      .expect(404);
    const list = (
      await api().get('/v1/recurring-plans?as=pro').set('Authorization', p.auth).expect(200)
    ).body as RecurringPlanDto[];
    expect(list.map((x) => x.id)).toEqual([plan.id]);
  });

  it('client skips an unpaid date for free; a paid date must be cancelled as a booking', async () => {
    const { c, plan } = await weeklyPlan();
    const [first, second] = await occurrences(plan.id);
    const skipped = (
      await api()
        .post(`/v1/recurring-plans/${plan.id}/skip`)
        .set('Authorization', c.auth)
        .send({ start: first?.scheduledStart?.toISOString() })
        .expect(200)
    ).body as RecurringPlanDto;
    expect(skipped.upcoming[0]?.state).toBe('SKIPPED');
    const b1 = await db().booking.findUniqueOrThrow({ where: { id: first?.id ?? '' } });
    expect(b1.status).toBe('CANCELLED');
    expect(b1.cancellationFeeCents).toBe(0);
    // Repeated tap is harmless; the date is not generated again.
    await api()
      .post(`/v1/recurring-plans/${plan.id}/skip`)
      .set('Authorization', c.auth)
      .send({ start: first?.scheduledStart?.toISOString() })
      .expect(200);
    expect(await plans().generate(plan.id)).toBe(0);

    await api()
      .post(`/v1/bookings/${second?.id ?? ''}/pay`)
      .set('Authorization', c.auth)
      .send({ method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
      .expect(200);
    const paid = await api()
      .post(`/v1/recurring-plans/${plan.id}/skip`)
      .set('Authorization', c.auth)
      .send({ start: second?.scheduledStart?.toISOString() })
      .expect(409);
    expect(errorOf(paid).code).toBe('OCCURRENCE_ALREADY_PAID');
    const wrong = await api()
      .post(`/v1/recurring-plans/${plan.id}/skip`)
      .set('Authorization', c.auth)
      .send({ start: new Date((second?.scheduledStart?.getTime() ?? 0) + 3_600_000).toISOString() })
      .expect(400);
    expect(errorOf(wrong).code).toBe('NOT_AN_OCCURRENCE');
  });

  it('pause drops unpaid dates and stops; resume books them again; cancel ends it', async () => {
    const { c, p, plan } = await weeklyPlan();
    const paused = (
      await api()
        .post(`/v1/recurring-plans/${plan.id}/pause`)
        .set('Authorization', c.auth)
        .expect(200)
    ).body as RecurringPlanDto;
    expect(paused.status).toBe('PAUSED');
    expect(paused.allowedActions).toEqual(['RESUME', 'CANCEL']);
    expect(paused.upcoming).toEqual([]);
    expect(await occurrences(plan.id)).toHaveLength(0); // cancelled and detached
    expect(await plans().generate(plan.id)).toBe(0);
    expect(
      await db().notification.count({
        where: { userId: p.userId, type: 'RECURRING_PLAN_CHANGED' },
      }),
    ).toBe(1);

    await api()
      .post(`/v1/recurring-plans/${plan.id}/resume`)
      .set('Authorization', c.auth)
      .expect(200);
    expect((await occurrences(plan.id)).map((o) => o.status)).toEqual([
      'PENDING_PAYMENT',
      'PENDING_PAYMENT',
    ]);
    const again = await api()
      .post(`/v1/recurring-plans/${plan.id}/resume`)
      .set('Authorization', c.auth)
      .expect(409);
    expect(errorOf(again).code).toBe('PLAN_NOT_PAUSED');

    const [first] = await occurrences(plan.id);
    await api()
      .post(`/v1/bookings/${first?.id ?? ''}/pay`)
      .set('Authorization', c.auth)
      .send({ method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
      .expect(200);
    const ended = (
      await api()
        .post(`/v1/recurring-plans/${plan.id}/cancel`)
        .set('Authorization', c.auth)
        .expect(200)
    ).body as RecurringPlanDto;
    expect(ended.status).toBe('CANCELLED');
    expect(ended.allowedActions).toEqual([]);
    // The paid date stays (normal cancellation rules apply to it); the unpaid one is dropped.
    expect((await occurrences(plan.id)).map((o) => o.status)).toEqual(['CONFIRMED']);
    expect(ended.upcoming.map((u) => u.state)).toEqual(['BOOKED']);
  });

  it('professional declines a date only with 7 days of notice; client is pointed to others', async () => {
    const { c, p, plan } = await weeklyPlan();
    const [first, second] = await occurrences(plan.id);
    const late = await api()
      .post(`/v1/recurring-plans/${plan.id}/decline`)
      .set('Authorization', p.auth)
      .send({ start: first?.scheduledStart?.toISOString() })
      .expect(409);
    expect(errorOf(late).code).toBe('DECLINE_TOO_LATE');
    await api()
      .post(`/v1/recurring-plans/${plan.id}/decline`)
      .set('Authorization', c.auth)
      .send({ start: second?.scheduledStart?.toISOString() })
      .expect(404);

    await api()
      .post(`/v1/bookings/${second?.id ?? ''}/pay`)
      .set('Authorization', c.auth)
      .send({ method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
      .expect(200);
    const after = (
      await api()
        .post(`/v1/recurring-plans/${plan.id}/decline`)
        .set('Authorization', p.auth)
        .send({ start: second?.scheduledStart?.toISOString() })
        .expect(200)
    ).body as RecurringPlanDto;
    expect(after.upcoming[1]?.state).toBe('DECLINED');
    const b2 = await db().booking.findUniqueOrThrow({ where: { id: second?.id ?? '' } });
    expect(b2.status).toBe('CANCELLED');
    expect(b2.cancelledBy).toBe('PROFESSIONAL');
    expect(b2.cancellationFeeCents).toBe(0);
    const n = await db().notification.findFirstOrThrow({
      where: { userId: c.userId, type: 'RECURRING_DATE_UNAVAILABLE' },
    });
    expect(n.data).toMatchObject({ link: { screen: 'category', slug: 'jardinagem' } });
    expect(after.status).toBe('ACTIVE'); // the plan goes on
  });

  it('a date the professional already filled is marked unavailable instead of double-booking', async () => {
    const c = await client();
    const p = await pro();
    const source = await booking(c, p, at(-3));
    const otherClient = await client();
    await booking(otherClient, p, new Date(at(-3).getTime() + 14 * DAY), false);
    const plan = (
      await api()
        .post('/v1/recurring-plans')
        .set('Authorization', c.auth)
        .send({ bookingId: source, frequency: 'WEEKLY' })
        .expect(201)
    ).body as RecurringPlanDto;
    expect(plan.upcoming.slice(0, 2).map((u) => u.state)).toEqual(['BOOKED', 'UNAVAILABLE']);
    expect(await occurrences(plan.id)).toHaveLength(1);
    expect(
      await db().notification.count({
        where: { userId: c.userId, type: 'RECURRING_DATE_UNAVAILABLE' },
      }),
    ).toBe(1);
  });

  it('professional ends the plan: dates 7+ days ahead are cancelled, nearer ones stay', async () => {
    const { c, p, plan } = await weeklyPlan();
    const ended = (
      await api()
        .post(`/v1/recurring-plans/${plan.id}/end`)
        .set('Authorization', p.auth)
        .expect(200)
    ).body as RecurringPlanDto;
    expect(ended.status).toBe('CANCELLED');
    expect((await occurrences(plan.id)).map((o) => [o.status, o.cancelledBy])).toEqual([
      ['PENDING_PAYMENT', null],
      ['CANCELLED', 'PROFESSIONAL'],
    ]);
    expect(
      await db().notification.count({
        where: { userId: c.userId, type: 'RECURRING_PLAN_CHANGED' },
      }),
    ).toBe(1);
    await api().post(`/v1/recurring-plans/${plan.id}/end`).set('Authorization', p.auth).expect(409);
  });

  it('monthly plans keep the nth weekday', async () => {
    const c = await client();
    const p = await pro();
    const source = await booking(c, p, at(-3));
    const plan = (
      await api()
        .post('/v1/recurring-plans')
        .set('Authorization', c.auth)
        .send({ bookingId: source, frequency: 'MONTHLY' })
        .expect(201)
    ).body as RecurringPlanDto;
    expect(plan.label).toMatch(/^Todo mês · \dª /);
    const starts = plan.upcoming.map((u) => new Date(u.start));
    expect(starts.length).toBeGreaterThanOrEqual(5);
    expect(new Set(starts.map((d) => new Date(d.getTime() - 3 * 3_600_000).getUTCDay())).size).toBe(
      1,
    );
  });
});
