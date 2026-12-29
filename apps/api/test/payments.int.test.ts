import { type BookingDto, calculatePrice } from '@ajeita/shared';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TokenService } from '../src/modules/auth/token.service.js';
import { BookingsService } from '../src/modules/orders/bookings.service.js';
import {
  FakePaymentProvider,
  SIGNATURE_HEADER,
} from '../src/modules/payments/fake-payment.provider.js';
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
const APPROVED = 'tok_test_visa_4242_approved';
const PRICE = calculatePrice(15000);

describe('payments: escrow, ledger, webhooks (integration, DEC-038)', () => {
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
  const fake = () => app.get(FakePaymentProvider);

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

  /** ESCROW, PRO_RECEIVABLE, PLATFORM_REVENUE, REFUNDS credit balances of one booking. */
  async function balances(bookingId: string) {
    const rows = await db().ledgerEntry.findMany({ where: { bookingId } });
    const bal = (account: string) =>
      rows
        .filter((r) => r.account === account)
        .reduce((a, r) => a + (r.direction === 'CREDIT' ? r.amountCents : -r.amountCents), 0);
    return {
      escrow: bal('ESCROW'),
      pro: bal('PRO_RECEIVABLE'),
      platform: bal('PLATFORM_REVENUE'),
      refunds: bal('REFUNDS'),
      lines: rows.length,
    };
  }

  /** Global invariant: every ledger transaction nets to zero. */
  async function ledgerBalanced(): Promise<boolean> {
    const bad = await db().$queryRaw<Array<{ n: bigint }>>`
      SELECT count(*) AS n FROM (
        SELECT transaction_id FROM ledger_entries GROUP BY transaction_id
        HAVING sum(CASE WHEN direction = 'DEBIT' THEN amount_cents ELSE -amount_cents END) <> 0
      ) t`;
    return Number(bad[0]!.n) === 0;
  }

  async function deliver(j: Awaited<ReturnType<typeof setup>>) {
    for (const to of ['EN_ROUTE', 'IN_PROGRESS', 'AWAITING_CONFIRMATION'])
      await j.post(j.proAuth, '/status', { to }).expect(200);
  }

  it('Pix: open QR code, same code on a repeated tap, confirmed by the signed webhook', async () => {
    const j = await setup();
    let b = (await j.post(j.c.auth, '/pay', { method: 'PIX' }).expect(200)).body as BookingDto;
    expect(b.status).toBe('PENDING_PAYMENT');
    expect(b.pendingPayment).toMatchObject({
      method: 'PIX',
      status: 'PENDING',
      amountCents: PRICE.totalCents,
      sandbox: true,
    });
    expect(b.pendingPayment!.pix!.copyPaste).toMatch(/^000201.*br\.gov\.bcb\.pix/);
    const again = (await j.post(j.c.auth, '/pay', { method: 'PIX' }).expect(200))
      .body as BookingDto;
    expect(again.pendingPayment!.id).toBe(b.pendingPayment!.id);
    expect((await balances(j.bookingId)).lines).toBe(0); // nothing held before the money arrives

    // Only the booking's client can use the sandbox "pay" button.
    const other = await authAs(app);
    await api()
      .post(`/v1/sandbox/payments/${b.pendingPayment!.id}/pay-pix`)
      .set('Authorization', other.auth)
      .expect(404);
    await api()
      .post(`/v1/sandbox/payments/${b.pendingPayment!.id}/pay-pix`)
      .set('Authorization', j.c.auth)
      .expect(200);
    b = await j.get();
    expect(b.status).toBe('CONFIRMED');
    expect(b.pendingPayment).toBeNull();
    expect(b.payments).toHaveLength(1);
    expect(b.payments[0]).toMatchObject({ status: 'CAPTURED', method: 'PIX', pix: null });
    expect(await balances(j.bookingId)).toMatchObject({ escrow: PRICE.totalCents, pro: 0 });
    // The professional never sees the client's payments.
    expect((await j.get(j.proAuth)).payments).toEqual([]);
  });

  it('webhook: bad or stale signature refused, duplicate delivery has no second effect', async () => {
    const j = await setup();
    const b = (await j.post(j.c.auth, '/pay', { method: 'PIX' }).expect(200)).body as BookingDto;
    const pay = await db().payment.findUniqueOrThrow({ where: { id: b.pendingPayment!.id } });
    const hook = fake().signedWebhook('payment.captured', {
      providerPaymentId: pay.providerPaymentId!,
      amountCents: pay.amountCents,
    });
    const send = (body: Buffer, headers: Record<string, string>) =>
      api()
        .post('/v1/webhooks/payments/fake')
        .set('Content-Type', 'application/json')
        .set(headers)
        .send(body.toString());

    const tampered = Buffer.from(hook.body.toString().replace(`${pay.amountCents}`, '1'));
    expect(errorOf(await send(tampered, hook.headers).expect(401)).code).toBe('WEBHOOK_INVALID');
    await send(hook.body, {}).expect(401);
    const old = Math.floor(Date.now() / 1000) - 3600;
    await send(hook.body, { [SIGNATURE_HEADER]: fake().sign(hook.body, old) }).expect(401);
    await api().post('/v1/webhooks/payments/other').send({}).expect(404);
    expect((await j.get()).status).toBe('PENDING_PAYMENT');

    expect((await send(hook.body, hook.headers).expect(200)).body).toEqual({
      received: true,
      duplicate: false,
    });
    const once = await balances(j.bookingId);
    expect((await send(hook.body, hook.headers).expect(200)).body).toEqual({
      received: true,
      duplicate: true,
    });
    expect(await balances(j.bookingId)).toEqual(once);
    expect((await j.get()).status).toBe('CONFIRMED');
  });

  it('card: declined and no-limit cards are refused with a clear message; only brand + last 4 kept', async () => {
    const j = await setup();
    const declined = await j
      .post(j.c.auth, '/pay', { method: 'CARD', cardToken: 'tok_test_visa_0002_declined' })
      .expect(402);
    expect(errorOf(declined)).toMatchObject({ code: 'CARD_DECLINED' });
    expect(errorOf(declined).message).toMatch(/recusou/);
    const poor = await j
      .post(j.c.auth, '/pay', { method: 'CARD', cardToken: 'tok_test_visa_9995_insufficient' })
      .expect(402);
    expect(errorOf(poor).code).toBe('INSUFFICIENT_FUNDS');
    await j.post(j.c.auth, '/pay', { method: 'CARD' }).expect(400); // token required
    expect((await j.get()).status).toBe('PENDING_PAYMENT');

    const b = (await j.post(j.c.auth, '/pay', { method: 'CARD', cardToken: APPROVED }).expect(200))
      .body as BookingDto;
    expect(b.status).toBe('CONFIRMED');
    expect(b.payments[0]!.card).toEqual({ brand: 'visa', last4: '4242' });
    const rows = await db().$queryRaw<Array<{ row: string }>>`
      SELECT row_to_json(p)::text AS row FROM payments p WHERE booking_id = ${j.bookingId}::uuid`;
    for (const r of rows) expect(r.row).not.toMatch(/\d{12,}/); // no card number stored, ever
    expect(await balances(j.bookingId)).toMatchObject({ escrow: PRICE.totalCents });
  });

  it('completion releases escrow: professional gets service − commission, platform commission + fee', async () => {
    const j = await setup();
    await j.post(j.c.auth, '/pay', { method: 'CARD', cardToken: APPROVED }).expect(200);
    await deliver(j);
    const b = await j.get();
    expect(b.autoReleaseAt).not.toBeNull();
    await j.post(j.c.auth, '/confirm').expect(200);
    expect(await balances(j.bookingId)).toMatchObject({
      escrow: 0,
      pro: PRICE.professionalNetCents,
      platform: PRICE.commissionCents + PRICE.clientFeeCents,
      refunds: 0,
    });
    const proLines = await db().ledgerEntry.findMany({
      where: { bookingId: j.bookingId, account: 'PRO_RECEIVABLE' },
    });
    expect(proLines.every((l) => l.professionalId === j.proId)).toBe(true);
    // Settled once: a second confirm attempt cannot release twice.
    await j.post(j.c.auth, '/confirm').expect(409);
    expect((await balances(j.bookingId)).pro).toBe(PRICE.professionalNetCents);
    expect(await ledgerBalanced()).toBe(true);
  });

  it('no answer 48 h after delivery: completed and released on read', async () => {
    const j = await setup();
    await j.post(j.c.auth, '/pay', { method: 'CARD', cardToken: APPROVED }).expect(200);
    await deliver(j);
    await db().booking.update({
      where: { id: j.bookingId },
      data: { deliveredAt: new Date(Date.now() - 49 * 3_600_000) },
    });
    const b = await j.get(j.proAuth);
    expect(b.status).toBe('COMPLETED');
    expect(await balances(j.bookingId)).toMatchObject({
      escrow: 0,
      pro: PRICE.professionalNetCents,
    });
    const pro = await db().professionalProfile.findUniqueOrThrow({ where: { id: j.proId } });
    expect(pro.completedJobs).toBe(1);
  });

  it('cancellation: early → full refund; late → the fee goes to the professional, the rest back', async () => {
    const early = await setup();
    await early.post(early.c.auth, '/pay', { method: 'CARD', cardToken: APPROVED }).expect(200);
    await early.post(early.c.auth, '/cancel').expect(200);
    expect(await balances(early.bookingId)).toMatchObject({
      escrow: 0,
      pro: 0,
      refunds: PRICE.totalCents,
    });
    const pay = await db().payment.findFirstOrThrow({ where: { bookingId: early.bookingId } });
    expect(pay).toMatchObject({ status: 'REFUNDED', refundedCents: PRICE.totalCents });
    expect(fake().refunds.some((r) => r.providerPaymentId === pay.providerPaymentId)).toBe(true);

    const late = await setup(3_600_000); // starts in 1 h
    await late.post(late.c.auth, '/pay', { method: 'CARD', cardToken: APPROVED }).expect(200);
    const b = (await late.post(late.c.auth, '/cancel').expect(200)).body as BookingDto;
    const fee = Math.max(1500, Math.round(15000 * 0.2));
    expect(b.cancellationFeeCents).toBe(fee);
    expect(await balances(late.bookingId)).toMatchObject({
      escrow: 0,
      pro: fee,
      platform: 0,
      refunds: PRICE.totalCents - fee,
    });
    expect(await ledgerBalanced()).toBe(true);
  });

  it('Pix paid after the booking was cancelled (or after it expired) is refunded at once', async () => {
    const j = await setup();
    const b = (await j.post(j.c.auth, '/pay', { method: 'PIX' }).expect(200)).body as BookingDto;
    const pay = await db().payment.findUniqueOrThrow({ where: { id: b.pendingPayment!.id } });
    await j.post(j.c.auth, '/cancel').expect(200);
    expect((await j.get()).pendingPayment).toBeNull();
    const hook = fake().signedWebhook('payment.captured', {
      providerPaymentId: pay.providerPaymentId!,
      amountCents: pay.amountCents,
    });
    await api()
      .post('/v1/webhooks/payments/fake')
      .set('Content-Type', 'application/json')
      .set(hook.headers)
      .send(hook.body.toString())
      .expect(200);
    expect((await j.get()).status).toBe('CANCELLED');
    expect(await db().payment.findUniqueOrThrow({ where: { id: pay.id } })).toMatchObject({
      status: 'REFUNDED',
      refundedCents: pay.amountCents,
    });
    expect(await balances(j.bookingId)).toMatchObject({ escrow: 0, refunds: pay.amountCents });

    // Expired code: not offered any more; a new tap creates a new one.
    const k = await setup();
    const first = (await k.post(k.c.auth, '/pay', { method: 'PIX' }).expect(200))
      .body as BookingDto;
    await db().payment.update({
      where: { id: first.pendingPayment!.id },
      data: { pixExpiresAt: new Date(Date.now() - 1000) },
    });
    expect((await k.get()).pendingPayment).toBeNull();
    const second = (await k.post(k.c.auth, '/pay', { method: 'PIX' }).expect(200))
      .body as BookingDto;
    expect(second.pendingPayment!.id).not.toBe(first.pendingPayment!.id);
    expect(await ledgerBalanced()).toBe(true);
  });

  it('the database refuses an unbalanced posting and edits to the ledger', async () => {
    const tx = crypto.randomUUID();
    await expect(
      db().ledgerEntry.create({
        data: { transactionId: tx, account: 'ESCROW', direction: 'CREDIT', amountCents: 100 },
      }),
    ).rejects.toThrow(/net to zero/);
    await db().ledgerEntry.createMany({
      data: [
        { transactionId: tx, account: 'ESCROW', direction: 'CREDIT', amountCents: 100 },
        { transactionId: tx, account: 'CLIENT_PAYABLE', direction: 'DEBIT', amountCents: 100 },
      ],
    });
    await expect(
      db().ledgerEntry.updateMany({ where: { transactionId: tx }, data: { amountCents: 1 } }),
    ).rejects.toThrow(/append-only/);
    await expect(db().ledgerEntry.deleteMany({ where: { transactionId: tx } })).rejects.toThrow(
      /append-only/,
    );
  });
});
