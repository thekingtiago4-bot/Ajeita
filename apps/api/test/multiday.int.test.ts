import { type BookingDto, calculatePrice, type ServiceRequestDto } from '@ajeita/shared';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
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
/** Same fee policy as the seeded category (default commission). */
const total = (cents: number) => calculatePrice(cents).totalCents;

const STAGES = [
  { title: 'Preparação e massa', priceCents: 60000, days: 2 },
  { title: 'Pintura das paredes', priceCents: 90000, days: 2 },
  { title: 'Acabamento e limpeza', priceCents: 30000, days: 1 },
];

describe('multi-day services: stages, work days, change orders (integration)', () => {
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

  async function pro(name: string) {
    const id = await createApprovedPro(app, {
      name,
      at: northOf(home, 2),
      categories: ['jardinagem'],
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
    const { TokenService } = await import('../src/modules/auth/token.service.js');
    const token = app
      .get(TokenService)
      .signAccess({ id: p.userId, roles: ['CLIENT', 'PROFESSIONAL'], sessionId: session.id });
    return { id, userId: p.userId, auth: `Bearer ${token}` };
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

  async function openRequest(c: { auth: string; addressId: string }) {
    const start = new Date(Date.now() + DAY);
    const res = await api()
      .post('/v1/requests')
      .set('Authorization', c.auth)
      .send({
        categorySlug: 'jardinagem',
        title: 'Reforma do jardim de inverno',
        description: 'Pintar paredes e muretas do jardim de inverno, uns 40 m².',
        addressId: c.addressId,
        preferredStart: start.toISOString(),
        preferredEnd: new Date(start.getTime() + 5 * DAY).toISOString(),
      })
      .expect(201);
    return res.body as ServiceRequestDto;
  }

  const propose = (auth: string, requestId: string, body: object) =>
    api()
      .post(`/v1/pro/opportunities/${requestId}/proposals`)
      .set('Authorization', auth)
      .send({ proposedStart: new Date(Date.now() + 2 * DAY).toISOString(), ...body });

  /** Client + pro with an accepted 3-stage, 5-day job (nothing paid yet). */
  async function stagedJob() {
    const c = await client();
    const p = await pro('Paulo Pinturas');
    const req = await openRequest(c);
    await propose(p.auth, req.id, {
      priceCents: 180000,
      multiDay: { workDays: 5, stages: STAGES },
    }).expect(201);
    const seen = (
      await api().get(`/v1/requests/${req.id}`).set('Authorization', c.auth).expect(200)
    ).body as ServiceRequestDto;
    const proposal = seen.proposals[0]!;
    const accepted = await api()
      .post(`/v1/proposals/${proposal.id}/accept`)
      .set('Authorization', c.auth)
      .expect(200);
    const bookingId = (accepted.body as { bookingId: string }).bookingId;
    const get = async (auth: string) =>
      (await api().get(`/v1/bookings/${bookingId}`).set('Authorization', auth).expect(200))
        .body as BookingDto;
    const b = await get(c.auth);
    const stage = (i: number) => b.multiDay!.stages[i]!.id;
    const post = (auth: string, path: string, body: object = {}) =>
      api().post(`/v1/bookings/${bookingId}${path}`).set('Authorization', auth).send(body);
    return { c, p, bookingId, proposal, get, stage, post };
  }

  it('proposal with stages: totals must match; the client sees days and stages; the booking moves only by stage', async () => {
    const c = await client();
    const p = await pro('Paulo Pinturas');
    const req = await openRequest(c);
    const bad = await propose(p.auth, req.id, {
      priceCents: 170000,
      multiDay: { workDays: 5, stages: STAGES },
    }).expect(400);
    expect(errorOf(bad).code).toBe('STAGES_TOTAL_MISMATCH');
    const badDays = await propose(p.auth, req.id, {
      priceCents: 180000,
      multiDay: { workDays: 4, stages: STAGES },
    }).expect(400);
    expect(errorOf(badDays).code).toBe('STAGES_DAYS_MISMATCH');

    const job = await stagedJob();
    expect(job.proposal.multiDay).toEqual({ workDays: 5, stages: STAGES });
    const b = await job.get(job.c.auth);
    expect(b.status).toBe('PENDING_PAYMENT');
    expect(b.allowedActions).toEqual(['CANCEL']);
    expect(b.multiDay!.stages.map((s) => [s.seq, s.title, s.status, s.allowedActions])).toEqual([
      [1, 'Preparação e massa', 'PENDING_PAYMENT', ['PAY']],
      [2, 'Pintura das paredes', 'PENDING_PAYMENT', ['PAY']],
      [3, 'Acabamento e limpeza', 'PENDING_PAYMENT', ['PAY']],
    ]);
    const sum = STAGES.reduce((a, s) => a + total(s.priceCents), 0);
    expect(b.price.serviceCents).toBe(180000);
    expect(b.price.totalCents).toBe(sum);
    expect(b.multiDay).toMatchObject({
      workDays: 5,
      daysWorked: 0,
      unpaidCents: sum,
      paidCents: 0,
    });

    // One-visit endpoints refuse a staged booking.
    expect(
      errorOf(
        await job
          .post(job.c.auth, '/pay', { method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
          .expect(409),
      ).code,
    ).toBe('STAGED_BOOKING');
    expect(
      errorOf(await job.post(job.p.auth, '/status', { to: 'IN_PROGRESS' }).expect(409)).code,
    ).toBe('STAGED_BOOKING');
    // A one-day proposal stays a regular booking.
    const plain = await openRequest(c);
    await propose(p.auth, plain.id, { priceCents: 15000 }).expect(201);
    const seen = (
      await api().get(`/v1/requests/${plain.id}`).set('Authorization', c.auth).expect(200)
    ).body as ServiceRequestDto;
    expect(seen.proposals[0]!.multiDay).toBeNull();
  });

  it('stage by stage: pay → start → check-in/out → deliver → confirm; dispute one stage without blocking the rest; release after 48 h', async () => {
    const j = await stagedJob();
    // Pro cannot start an unpaid stage; client pays stage 1 only.
    expect(errorOf(await j.post(j.p.auth, `/stages/${j.stage(0)}/start`).expect(409)).code).toBe(
      'STAGE_INVALID_STATE',
    );
    let b = (
      await j
        .post(j.c.auth, '/stages/pay', {
          method: 'CARD',
          cardToken: 'tok_test_visa_4242_approved',
          stageId: j.stage(0),
        })
        .expect(200)
    ).body as BookingDto;
    expect(b.status).toBe('CONFIRMED');
    expect(b.multiDay!.stages.map((s) => s.status)).toEqual([
      'PAID',
      'PENDING_PAYMENT',
      'PENDING_PAYMENT',
    ]);
    expect(b.multiDay!.paidCents).toBe(total(60000));
    expect((await j.get(j.p.auth)).address?.street).toBe('Av. Paulista'); // paid ⇒ address unlocked
    // Repeated tap on the same stage is idempotent.
    await j
      .post(j.c.auth, '/stages/pay', {
        method: 'CARD',
        cardToken: 'tok_test_visa_4242_approved',
        stageId: j.stage(0),
      })
      .expect(200);
    expect(await db().payment.count({ where: { bookingId: j.bookingId } })).toBe(1);

    expect(errorOf(await j.post(j.p.auth, '/check-in').expect(409)).code).toBe('NO_STAGE_RUNNING');
    b = (await j.post(j.p.auth, `/stages/${j.stage(0)}/start`).expect(200)).body as BookingDto;
    expect(b.status).toBe('IN_PROGRESS');
    expect(b.multiDay!.canCheckIn).toBe(true);
    b = (await j.post(j.p.auth, '/check-in').expect(200)).body as BookingDto;
    expect(b.multiDay).toMatchObject({ daysWorked: 1, canCheckIn: false, canCheckOut: true });
    expect(errorOf(await j.post(j.p.auth, '/check-in').expect(409)).code).toBe(
      'ALREADY_CHECKED_IN',
    );
    b = (await j.post(j.p.auth, '/check-out').expect(200)).body as BookingDto;
    expect(b.multiDay!.sessions[0]!.checkOutAt).not.toBeNull();
    expect(errorOf(await j.post(j.p.auth, '/check-out').expect(409)).code).toBe('NOT_CHECKED_IN');
    // Yesterday's session counts as another work day.
    await db().workSession.updateMany({
      where: { bookingId: j.bookingId },
      data: { day: new Date(Date.now() - DAY - 4 * 3_600_000) },
    });
    b = (await j.post(j.p.auth, '/check-in').expect(200)).body as BookingDto;
    expect(b.multiDay!.daysWorked).toBe(2);

    b = (await j.post(j.p.auth, `/stages/${j.stage(0)}/deliver`).expect(200)).body as BookingDto;
    expect(b.multiDay!.stages[0]!.status).toBe('AWAITING_CONFIRMATION');
    expect(b.status).toBe('IN_PROGRESS'); // more stages to go
    const note = await db().notification.findFirst({
      where: { userId: j.c.userId, type: 'STAGE_DELIVERED' },
    });
    expect(note?.title).toBe('Etapa entregue: Preparação e massa');
    b = (await j.post(j.c.auth, `/stages/${j.stage(0)}/confirm`).expect(200)).body as BookingDto;
    expect(b.multiDay!.stages[0]!.status).toBe('COMPLETED');
    expect(b.multiDay!.releasedCents).toBe(total(60000));

    // Pay the rest at once, twice in parallel: one charge funds both stages, never charged twice.
    const both = await Promise.all([
      j.post(j.c.auth, '/stages/pay', { method: 'CARD', cardToken: 'tok_test_visa_4242_approved' }),
      j.post(j.c.auth, '/stages/pay', { method: 'CARD', cardToken: 'tok_test_visa_4242_approved' }),
    ]);
    // The second tap is either served after the first (200) or told a charge is running (409).
    expect(both.map((r) => r.status)).toContain(200);
    for (const r of both) if (r.status !== 200) expect(errorOf(r).code).toBe('PAYMENT_IN_PROGRESS');
    const captured = await db().payment.findMany({
      where: { bookingId: j.bookingId, status: 'CAPTURED' },
      orderBy: { createdAt: 'asc' },
    });
    expect(captured).toHaveLength(2);
    expect([...captured[1]!.stageIds].sort()).toEqual([j.stage(1), j.stage(2)].sort());
    expect(captured[1]!.amountCents).toBe(total(90000) + total(30000));
    // Stage 3 must wait for stage 2.
    expect(errorOf(await j.post(j.p.auth, `/stages/${j.stage(2)}/start`).expect(409)).code).toBe(
      'STAGE_OUT_OF_ORDER',
    );
    await j.post(j.p.auth, `/stages/${j.stage(1)}/start`).expect(200);
    await j.post(j.p.auth, `/stages/${j.stage(1)}/deliver`).expect(200);
    expect(
      (await j.post(j.c.auth, `/stages/${j.stage(1)}/dispute`, { reason: 'curto' }).expect(400))
        .status,
    ).toBe(400);
    b = (
      await j
        .post(j.c.auth, `/stages/${j.stage(1)}/dispute`, {
          reason: 'A parede do fundo ficou manchada e com falhas na tinta.',
        })
        .expect(200)
    ).body as BookingDto;
    expect(b.multiDay!.stages[1]!.status).toBe('DISPUTED');
    expect(await db().dispute.count({ where: { stageId: j.stage(1) } })).toBe(1);
    // The disputed stage does not block the last one.
    await j.post(j.p.auth, `/stages/${j.stage(2)}/start`).expect(200);
    b = (await j.post(j.p.auth, `/stages/${j.stage(2)}/deliver`).expect(200)).body as BookingDto;
    expect(b.status).toBe('AWAITING_CONFIRMATION');
    expect(b.multiDay!.stages[2]!.autoReleaseAt).not.toBeNull();

    // 48 h without a dispute → released; booking stays open while one stage is disputed.
    await db().bookingStage.update({
      where: { id: j.stage(2) },
      data: { deliveredAt: new Date(Date.now() - 49 * 3_600_000) },
    });
    b = await j.get(j.c.auth);
    expect(b.multiDay!.stages.map((s) => s.status)).toEqual(['COMPLETED', 'DISPUTED', 'COMPLETED']);
    expect(b.status).toBe('AWAITING_CONFIRMATION');
    expect(b.multiDay!.releasedCents).toBe(total(60000) + total(30000));
  });

  it('last stage confirmed completes the job and counts one completed service', async () => {
    const j = await stagedJob();
    await j
      .post(j.c.auth, '/stages/pay', { method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
      .expect(200);
    for (let i = 0; i < 3; i++) {
      await j.post(j.p.auth, `/stages/${j.stage(i)}/start`).expect(200);
      await j.post(j.p.auth, `/stages/${j.stage(i)}/deliver`).expect(200);
      await j.post(j.c.auth, `/stages/${j.stage(i)}/confirm`).expect(200);
    }
    const b = await j.get(j.c.auth);
    expect(b.status).toBe('COMPLETED');
    expect(b.allowedActions).toEqual([]);
    expect(b.canMakeRecurring).toBe(false);
    const profile = await db().professionalProfile.findUniqueOrThrow({ where: { id: j.p.id } });
    expect(profile.completedJobs).toBe(1);
  });

  it('change orders: more scope becomes a new stage; less scope lowers a stage not started and refunds it', async () => {
    const j = await stagedJob();
    await j
      .post(j.c.auth, '/stages/pay', { method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
      .expect(200);
    await j.post(j.p.auth, `/stages/${j.stage(0)}/start`).expect(200);

    let b = (
      await j
        .post(j.p.auth, '/change-orders', {
          description: 'Pintar também o teto da varanda',
          deltaCents: 40000,
          extraDays: 1,
        })
        .expect(200)
    ).body as BookingDto;
    expect(b.multiDay!.canProposeChange).toBe(false);
    expect(
      errorOf(
        await j
          .post(j.p.auth, '/change-orders', { description: 'Outra mudança', deltaCents: 10000 })
          .expect(409),
      ).code,
    ).toBe('CHANGE_PENDING');
    const co = (await j.get(j.c.auth)).multiDay!.changeOrders[0]!;
    expect(co).toMatchObject({ status: 'PROPOSED', deltaCents: 40000, extraDays: 1 });
    // Two answers at once: exactly one wins.
    const answers = await Promise.all([
      j.post(j.c.auth, `/change-orders/${co.id}/answer`, { approve: true }),
      j.post(j.c.auth, `/change-orders/${co.id}/answer`, { approve: true }),
    ]);
    expect(answers.map((r) => r.status).sort()).toEqual([200, 409]);
    b = await j.get(j.c.auth);
    expect(b.multiDay!.workDays).toBe(6);
    expect(b.multiDay!.stages[3]).toMatchObject({
      seq: 4,
      title: 'Aditivo: Pintar também o teto da varanda',
      status: 'PENDING_PAYMENT',
      fromChangeOrder: true,
      serviceCents: 40000,
    });
    expect(b.price.serviceCents).toBe(220000);

    // Cheaper: a running stage cannot shrink; a paid stage not started can, with a refund.
    expect(
      errorOf(
        await j
          .post(j.p.auth, '/change-orders', {
            description: 'Sem a mureta',
            deltaCents: -10000,
            targetStageId: j.stage(0),
          })
          .expect(409),
      ).code,
    ).toBe('STAGE_NOT_REDUCIBLE');
    await j
      .post(j.p.auth, '/change-orders', {
        description: 'Acabamento sem a mureta do fundo',
        deltaCents: -10000,
        targetStageId: j.stage(2),
      })
      .expect(200);
    const co2 = (await j.get(j.c.auth)).multiDay!.changeOrders.find(
      (x) => x.status === 'PROPOSED',
    )!;
    expect(co2.targetStageTitle).toBe('Acabamento e limpeza');
    b = (await j.post(j.c.auth, `/change-orders/${co2.id}/answer`, { approve: true }).expect(200))
      .body as BookingDto;
    expect(b.multiDay!.stages[2]!.serviceCents).toBe(20000);
    expect(b.multiDay!.refundedCents).toBe(total(30000) - total(20000));
    expect(b.price.serviceCents).toBe(210000);
    const pay = await db().payment.findFirstOrThrow({ where: { stageIds: { has: j.stage(2) } } });
    expect(pay.status).toBe('PARTIALLY_REFUNDED');

    // Rejected: nothing changes.
    await j
      .post(j.p.auth, '/change-orders', { description: 'Trocar a cor', deltaCents: 5000 })
      .expect(200);
    const co3 = (await j.get(j.c.auth)).multiDay!.changeOrders.find(
      (x) => x.status === 'PROPOSED',
    )!;
    b = (await j.post(j.c.auth, `/change-orders/${co3.id}/answer`, { approve: false }).expect(200))
      .body as BookingDto;
    expect(b.multiDay!.stages).toHaveLength(4);
    expect(b.price.serviceCents).toBe(210000);
  });

  it('proportional cancellation: done is paid, running stage pays the fee, untouched stages are refunded', async () => {
    const j = await stagedJob();
    await j
      .post(j.c.auth, '/stages/pay', {
        method: 'CARD',
        cardToken: 'tok_test_visa_4242_approved',
        stageId: j.stage(0),
      })
      .expect(200);
    await j
      .post(j.c.auth, '/stages/pay', {
        method: 'CARD',
        cardToken: 'tok_test_visa_4242_approved',
        stageId: j.stage(1),
      })
      .expect(200);
    await j.post(j.p.auth, `/stages/${j.stage(0)}/start`).expect(200);
    await j.post(j.p.auth, `/stages/${j.stage(0)}/deliver`).expect(200);
    await j.post(j.c.auth, `/stages/${j.stage(0)}/confirm`).expect(200);
    await j.post(j.p.auth, `/stages/${j.stage(1)}/start`).expect(200);
    // Booking is IN_PROGRESS: a one-visit booking could not be cancelled now, a multi-day job can.
    expect((await j.get(j.c.auth)).allowedActions).toEqual(['CANCEL']);
    const b = (await j.post(j.c.auth, '/cancel').expect(200)).body as BookingDto;
    expect(b.status).toBe('CANCELLED');
    expect(b.multiDay!.stages.map((s) => s.status)).toEqual(['COMPLETED', 'REFUNDED', 'CANCELLED']);
    const fee = Math.max(1500, Math.round(90000 * 0.2));
    expect(b.cancellationFeeCents).toBe(fee);
    expect(b.multiDay!.refundedCents).toBe(total(90000) - fee);
    expect(b.multiDay!.releasedCents).toBe(total(60000));
    expect(b.multiDay!.stages.every((s) => s.allowedActions.length === 0)).toBe(true);

    // Ledger (DEC-038): nothing left in escrow; stage 1 split pro/platform, stage 2's fee to the pro.
    const lines = await db().ledgerEntry.findMany({ where: { bookingId: j.bookingId } });
    const bal = (account: string) =>
      lines
        .filter((l) => l.account === account)
        .reduce((a, l) => a + (l.direction === 'CREDIT' ? l.amountCents : -l.amountCents), 0);
    const s1 = calculatePrice(60000);
    expect(bal('ESCROW')).toBe(0);
    expect(bal('PRO_RECEIVABLE')).toBe(s1.professionalNetCents + fee);
    expect(bal('PLATFORM_REVENUE')).toBe(s1.commissionCents + s1.clientFeeCents);
    expect(bal('REFUNDS')).toBe(total(90000) - fee);
    for (const stageId of [j.stage(0), j.stage(1)]) {
      const held = lines
        .filter((l) => l.stageId === stageId && l.account === 'ESCROW')
        .reduce((a, l) => a + (l.direction === 'CREDIT' ? l.amountCents : -l.amountCents), 0);
      expect(held).toBe(0);
    }
  });

  it('professional cancelling never charges the client; outsiders get 404; one-visit bookings refuse stage routes', async () => {
    const j = await stagedJob();
    await j
      .post(j.c.auth, '/stages/pay', { method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
      .expect(200);
    await j.post(j.p.auth, `/stages/${j.stage(0)}/start`).expect(200);

    const stranger = await authAs(app);
    const otherPro = await pro('Outro Pintor');
    await j
      .post(stranger.auth, '/stages/pay', {
        method: 'CARD',
        cardToken: 'tok_test_visa_4242_approved',
      })
      .expect(404);
    await j.post(otherPro.auth, `/stages/${j.stage(0)}/deliver`).expect(404);
    await j.post(otherPro.auth, '/check-in').expect(404);
    await j.post(j.c.auth, `/stages/${j.stage(0)}/deliver`).expect(404); // client cannot act as pro
    await j.post(j.p.auth, `/stages/${j.stage(0)}/confirm`).expect(404); // pro cannot confirm
    await api().get(`/v1/bookings/${j.bookingId}`).set('Authorization', stranger.auth).expect(404);

    const b = (await j.post(j.p.auth, '/cancel').expect(200)).body as BookingDto;
    expect(b.cancellationFeeCents).toBe(0);
    expect(b.cancelledBy).toBe('PROFESSIONAL');
    expect(b.multiDay!.refundedCents).toBe(STAGES.reduce((a, s) => a + total(s.priceCents), 0));

    // A regular one-day booking has no stages.
    const c2 = await client();
    const req = await openRequest(c2);
    await propose(j.p.auth, req.id, { priceCents: 15000 }).expect(201);
    const seen = (
      await api().get(`/v1/requests/${req.id}`).set('Authorization', c2.auth).expect(200)
    ).body as ServiceRequestDto;
    const acc = await api()
      .post(`/v1/proposals/${seen.proposals[0]!.id}/accept`)
      .set('Authorization', c2.auth)
      .expect(200);
    const id = (acc.body as { bookingId: string }).bookingId;
    const plain = (await api().get(`/v1/bookings/${id}`).set('Authorization', c2.auth).expect(200))
      .body as BookingDto;
    expect(plain.multiDay).toBeNull();
    const res = await api()
      .post(`/v1/bookings/${id}/stages/pay`)
      .set('Authorization', c2.auth)
      .send({ method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
      .expect(409);
    expect(errorOf(res).code).toBe('NOT_STAGED');
  });
});
