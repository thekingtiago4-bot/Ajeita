import {
  type BookingDto,
  type OpportunityDto,
  saoPauloParts,
  saoPauloToUtc,
  type ServiceRequestDto,
} from '@ajeita/shared';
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

/** Next Monday (São Paulo) at least 2 days ahead, as a local date string. */
function nextMonday(): string {
  let d = new Date(Date.now() + 2 * DAY);
  while (saoPauloParts(d).weekday !== 1) d = new Date(d.getTime() + DAY);
  return saoPauloParts(d).date;
}

describe('requests, proposals and bookings (integration)', () => {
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

  /** Approved pro + its bearer header. */
  async function pro(
    name: string,
    opts: { at?: { lat: number; lng: number }; radiusKm?: number; categories?: string[] } = {},
  ) {
    const id = await createApprovedPro(app, {
      name,
      at: opts.at ?? northOf(home, 2),
      radiusKm: opts.radiusKm,
      categories: opts.categories ?? ['jardinagem'],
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

  async function clientWithAddress() {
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

  async function openRequest(client: { auth: string; addressId: string }) {
    const start = new Date(Date.now() + DAY);
    const res = await api()
      .post('/v1/requests')
      .set('Authorization', client.auth)
      .send({
        categorySlug: 'jardinagem',
        title: 'Corte de grama',
        description: 'Quintal de uns 80 m², com algumas plantas para podar.',
        addressId: client.addressId,
        preferredStart: start.toISOString(),
        preferredEnd: new Date(start.getTime() + 3 * DAY).toISOString(),
      })
      .expect(201);
    return res.body as ServiceRequestDto;
  }

  const propose = (auth: string, requestId: string, priceCents = 15000) =>
    api()
      .post(`/v1/pro/opportunities/${requestId}/proposals`)
      .set('Authorization', auth)
      .send({
        priceCents,
        proposedStart: new Date(Date.now() + 2 * DAY).toISOString(),
        message: 'Levo cortador e rastelo.',
      });

  it('full scheduled flow: request → proposals → accept → pay → status → confirm', async () => {
    const client = await clientWithAddress();
    const a = await pro('Ana Jardins');
    const b = await pro('Beto Verde', { at: northOf(home, 4) });
    const far = await pro('Longe', { at: northOf(home, 30), radiusKm: 10 });
    const otherCat = await pro('Piscineiro', { categories: ['piscina'] });
    const req = await openRequest(client);
    expect(req).toMatchObject({ status: 'OPEN', proposalCount: 0, maxProposals: 5 });

    const seen = (await api().get('/v1/pro/opportunities').set('Authorization', a.auth).expect(200))
      .body as OpportunityDto[];
    expect(seen.map((o) => o.id)).toEqual([req.id]);
    expect(seen[0]).toMatchObject({
      district: 'Bela Vista',
      clientFirstName: 'Teste',
      distanceKm: 2,
    });
    expect(JSON.stringify(seen)).not.toContain('Paulista'); // street hidden before booking
    for (const p of [far, otherCat]) {
      expect((await api().get('/v1/pro/opportunities').set('Authorization', p.auth)).body).toEqual(
        [],
      );
      await propose(p.auth, req.id).expect(404);
    }

    await propose(a.auth, req.id, 15000).expect(201);
    await propose(b.auth, req.id, 18000).expect(201);
    const dup = await propose(a.auth, req.id).expect(409);
    expect(errorOf(dup).code).toBe('PROPOSAL_EXISTS');

    const withProposals = (
      await api().get(`/v1/requests/${req.id}`).set('Authorization', client.auth)
    ).body as ServiceRequestDto;
    expect(withProposals.proposals.map((p) => p.priceCents)).toEqual([15000, 18000]);
    const chosen = withProposals.proposals[0]!;

    const { bookingId } = (
      await api()
        .post(`/v1/proposals/${chosen.id}/accept`)
        .set('Authorization', client.auth)
        .expect(200)
    ).body as { bookingId: string };
    const second = await api()
      .post(`/v1/proposals/${withProposals.proposals[1]!.id}/accept`)
      .set('Authorization', client.auth)
      .expect(409);
    expect(errorOf(second).code).toBe('PROPOSAL_UNAVAILABLE');

    let booking = (await api().get(`/v1/bookings/${bookingId}`).set('Authorization', client.auth))
      .body as BookingDto;
    expect(booking).toMatchObject({
      status: 'PENDING_PAYMENT',
      viewerRole: 'CLIENT',
      allowedActions: ['PAY', 'CANCEL'],
      price: {
        serviceCents: 15000,
        clientFeeCents: 750,
        totalCents: 15750,
        commissionCents: 2250,
        professionalNetCents: 12750,
      },
    });
    const proView = (await api().get(`/v1/bookings/${bookingId}`).set('Authorization', a.auth))
      .body as BookingDto;
    expect(proView.address).toBeNull(); // not paid yet
    expect(proView.district).toBe('Bela Vista');

    booking = (
      await api()
        .post(`/v1/bookings/${bookingId}/pay`)
        .set('Authorization', client.auth)
        .send({ method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
        .expect(200)
    ).body as BookingDto;
    expect(booking.status).toBe('CONFIRMED');
    await api()
      .post(`/v1/bookings/${bookingId}/pay`)
      .set('Authorization', client.auth)
      .send({ method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
      .expect(200); // idempotent
    expect(await db().payment.count({ where: { bookingId } })).toBe(1);
    expect(
      (
        (await api().get(`/v1/bookings/${bookingId}`).set('Authorization', a.auth))
          .body as BookingDto
      ).address?.street,
    ).toBe('Av. Paulista');

    await api()
      .post(`/v1/bookings/${bookingId}/status`)
      .set('Authorization', client.auth)
      .send({ to: 'EN_ROUTE' })
      .expect(404);
    for (const to of ['EN_ROUTE', 'IN_PROGRESS', 'AWAITING_CONFIRMATION']) {
      await api()
        .post(`/v1/bookings/${bookingId}/status`)
        .set('Authorization', a.auth)
        .send({ to })
        .expect(200);
    }
    await api().post(`/v1/bookings/${bookingId}/confirm`).set('Authorization', a.auth).expect(404);
    booking = (
      await api()
        .post(`/v1/bookings/${bookingId}/confirm`)
        .set('Authorization', client.auth)
        .expect(200)
    ).body as BookingDto;
    expect(booking.status).toBe('COMPLETED');
    expect(booking.events.map((e) => e.toStatus)).toEqual([
      'PENDING_PAYMENT',
      'CONFIRMED',
      'EN_ROUTE',
      'IN_PROGRESS',
      'AWAITING_CONFIRMATION',
      'COMPLETED',
    ]);
    expect(
      (await db().professionalProfile.findUniqueOrThrow({ where: { id: a.id } })).completedJobs,
    ).toBe(1);

    const finalReq = (await api().get(`/v1/requests/${req.id}`).set('Authorization', client.auth))
      .body as ServiceRequestDto;
    expect(finalReq).toMatchObject({ status: 'BOOKED', bookingId });
    const invalid = await api()
      .post(`/v1/bookings/${bookingId}/cancel`)
      .set('Authorization', client.auth)
      .expect(409);
    expect(errorOf(invalid).code).toBe('BOOKING_INVALID_TRANSITION');
  });

  it('caps proposals at 5 under concurrency; withdrawing reopens the request', async () => {
    const client = await clientWithAddress();
    const req = await openRequest(client);
    const pros = await Promise.all(
      Array.from({ length: 7 }, (_, i) => pro(`Pro ${i}`, { at: northOf(home, 1 + i * 0.3) })),
    );
    const results = await Promise.all(pros.map((p) => propose(p.auth, req.id)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(5);
    expect(
      results.filter((r) => r.status === 409).every((r) => errorOf(r).code === 'REQUEST_FULL'),
    ).toBe(true);
    expect((await db().serviceRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe(
      'PROPOSALS_CLOSED',
    );

    const winner = pros[results.findIndex((r) => r.status === 201)]!;
    const mine = (
      await api().get(`/v1/pro/opportunities/${req.id}`).set('Authorization', winner.auth)
    ).body as OpportunityDto;
    await api()
      .post(`/v1/pro/proposals/${mine.myProposal!.id}/withdraw`)
      .set('Authorization', winner.auth)
      .expect(204);
    expect((await db().serviceRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe(
      'OPEN',
    );
  });

  it('two simultaneous accepts book exactly once', async () => {
    const client = await clientWithAddress();
    const req = await openRequest(client);
    const [a, b] = await Promise.all([pro('A'), pro('B')]);
    await propose(a.auth, req.id).expect(201);
    await propose(b.auth, req.id).expect(201);
    const ids = (
      (await api().get(`/v1/requests/${req.id}`).set('Authorization', client.auth))
        .body as ServiceRequestDto
    ).proposals.map((p) => p.id);
    const res = await Promise.all(
      ids.map((id) => api().post(`/v1/proposals/${id}/accept`).set('Authorization', client.auth)),
    );
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await db().booking.count()).toBe(1);
  });

  it('applies cancellation fees from the shared rules', async () => {
    const client = await clientWithAddress();
    const a = await pro('A');
    const req = await openRequest(client);
    await propose(a.auth, req.id, 20000).expect(201);
    const pid = (
      (await api().get(`/v1/requests/${req.id}`).set('Authorization', client.auth))
        .body as ServiceRequestDto
    ).proposals[0]!.id;
    const { bookingId } = (
      await api().post(`/v1/proposals/${pid}/accept`).set('Authorization', client.auth)
    ).body as { bookingId: string };
    await api()
      .post(`/v1/bookings/${bookingId}/pay`)
      .set('Authorization', client.auth)
      .send({ method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
      .expect(200);
    // Move the start to 1h from now: late cancellation (20%, min R$ 15).
    await db().booking.update({
      where: { id: bookingId },
      data: { scheduledStart: new Date(Date.now() + 3_600_000) },
    });
    const cancelled = (
      await api()
        .post(`/v1/bookings/${bookingId}/cancel`)
        .set('Authorization', client.auth)
        .expect(200)
    ).body as BookingDto;
    expect(cancelled).toMatchObject({
      status: 'CANCELLED',
      cancelledBy: 'CLIENT',
      cancellationFeeCents: 4000,
    });
  });

  it('professional cancellation and unpaid cancellation carry no fee', async () => {
    const client = await clientWithAddress();
    const a = await pro('A');
    for (const [who, pay] of [
      ['pro', true],
      ['client', false],
    ] as const) {
      const req = await openRequest(client);
      await propose(a.auth, req.id).expect(201);
      const pid = (
        (await api().get(`/v1/requests/${req.id}`).set('Authorization', client.auth))
          .body as ServiceRequestDto
      ).proposals[0]!.id;
      const { bookingId } = (
        await api().post(`/v1/proposals/${pid}/accept`).set('Authorization', client.auth)
      ).body as { bookingId: string };
      if (pay)
        await api()
          .post(`/v1/bookings/${bookingId}/pay`)
          .set('Authorization', client.auth)
          .send({ method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
          .expect(200);
      const auth = who === 'pro' ? a.auth : client.auth;
      const res = (
        await api().post(`/v1/bookings/${bookingId}/cancel`).set('Authorization', auth).expect(200)
      ).body as BookingDto;
      expect(res.cancellationFeeCents).toBe(0);
    }
  });

  it('package booking respects availability, service area and conflicts', async () => {
    const client = await clientWithAddress();
    const a = await pro('A');
    await db().availabilitySlot.create({
      data: { professionalId: a.id, weekday: 1, startMinute: 480, endMinute: 1080 },
    });
    const cat = await db().serviceCategory.findUniqueOrThrow({ where: { slug: 'jardinagem' } });
    const pkg = await db().servicePackage.create({
      data: {
        professionalId: a.id,
        categoryId: cat.id,
        title: 'Corte',
        priceCents: 12000,
        durationMin: 120,
      },
    });
    const monday = nextMonday();
    const book = (minute: number, auth = client.auth, addressId = client.addressId) =>
      api()
        .post('/v1/bookings')
        .set('Authorization', auth)
        .send({
          packageId: pkg.id,
          addressId,
          scheduledStart: saoPauloToUtc(monday, minute).toISOString(),
        });

    expect(errorOf(await book(17 * 60).expect(400)).code).toBe('BOOKING_OUTSIDE_AVAILABILITY'); // 17–19h exceeds 18h
    const ok = (await book(9 * 60).expect(201)).body as BookingDto;
    expect(ok).toMatchObject({
      status: 'PENDING_PAYMENT',
      title: 'Corte',
      price: { serviceCents: 12000 },
    });
    expect(errorOf(await book(10 * 60).expect(409)).code).toBe('BOOKING_SLOT_TAKEN'); // overlaps 9–11h
    await book(11 * 60).expect(201);
    expect(errorOf(await book(14 * 60, a.auth, client.addressId).expect(400)).code).toBe(
      'SELF_BOOKING',
    );

    const farClient = await authAs(app);
    const farAddr = await api()
      .post('/v1/me/addresses')
      .set('Authorization', farClient.auth)
      .send({
        zip: '13010000',
        street: 'Rua X',
        number: '1',
        district: 'Centro',
        city: 'Campinas',
        state: 'SP',
        location: { lat: -22.9, lng: -47.06 },
      })
      .expect(201);
    const res = await book(14 * 60, farClient.auth, (farAddr.body as { id: string }).id).expect(
      422,
    );
    expect(errorOf(res).code).toBe('OUT_OF_SERVICE_AREA');
  });

  it('never exposes requests or bookings to non-participants', async () => {
    const client = await clientWithAddress();
    const stranger = await authAs(app);
    const a = await pro('A');
    const req = await openRequest(client);
    await propose(a.auth, req.id).expect(201);
    const pid = (
      (await api().get(`/v1/requests/${req.id}`).set('Authorization', client.auth))
        .body as ServiceRequestDto
    ).proposals[0]!.id;
    await api().get(`/v1/requests/${req.id}`).set('Authorization', stranger.auth).expect(404);
    await api().post(`/v1/proposals/${pid}/accept`).set('Authorization', stranger.auth).expect(404);
    const { bookingId } = (
      await api().post(`/v1/proposals/${pid}/accept`).set('Authorization', client.auth)
    ).body as { bookingId: string };
    for (const path of [`/v1/bookings/${bookingId}`])
      await api().get(path).set('Authorization', stranger.auth).expect(404);
    for (const action of ['pay', 'confirm', 'cancel']) {
      await api()
        .post(`/v1/bookings/${bookingId}/${action}`)
        .set('Authorization', stranger.auth)
        .send({ method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
        .expect(404);
    }
    expect((await api().get('/v1/bookings').set('Authorization', stranger.auth)).body).toEqual([]);
  });

  it('only approved professionals see opportunities; requests need a located address', async () => {
    const client = await authAs(app);
    await api().get('/v1/pro/opportunities').set('Authorization', client.auth).expect(403);
    const noGeo = await api()
      .post('/v1/me/addresses')
      .set('Authorization', client.auth)
      .send({
        zip: '00000000',
        street: 'Rua',
        number: '1',
        district: 'Bairro',
        city: 'Cidade Sem Cadastro',
        state: 'SP',
      })
      .expect(201);
    const start = new Date(Date.now() + DAY);
    const res = await api()
      .post('/v1/requests')
      .set('Authorization', client.auth)
      .send({
        categorySlug: 'jardinagem',
        title: 'Grama',
        description: 'Cortar a grama do quintal.',
        addressId: (noGeo.body as { id: string }).id,
        preferredStart: start.toISOString(),
        preferredEnd: new Date(start.getTime() + DAY).toISOString(),
      })
      .expect(422);
    expect(errorOf(res).code).toBe('ADDRESS_NO_LOCATION');
  });
});
