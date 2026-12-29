import {
  type ConversationDto,
  type MessagePageDto,
  type NotificationListDto,
  type ServiceRequestDto,
} from '@ajeita/shared';
import { type INestApplication } from '@nestjs/common';
import { type AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TokenService } from '../src/modules/auth/token.service.js';
import { FakePushProvider } from '../src/modules/notifications/push.provider.js';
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

describe('chat, notifications and realtime (integration)', () => {
  let app: INestApplication;
  let port: number;
  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_DISABLED: 'true' });
    await app.listen(0);
    port = (http(app).address() as AddressInfo).port;
  });
  beforeEach(async () => {
    await resetDb(app);
    await seedCategories(app);
    app.get(FakePushProvider).sent.length = 0;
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
    const s = await db().session.create({
      data: {
        userId: p.userId,
        family: crypto.randomUUID(),
        tokenHash: crypto.randomUUID(),
        expiresAt: new Date(Date.now() + DAY),
      },
    });
    const token = app
      .get(TokenService)
      .signAccess({ id: p.userId, roles: ['CLIENT', 'PROFESSIONAL'], sessionId: s.id });
    return { id, userId: p.userId, token, auth: `Bearer ${token}` };
  }

  async function scenario() {
    const client = await authAs(app);
    const addr = await api()
      .post('/v1/me/addresses')
      .set('Authorization', client.auth)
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
    const a = await pro('Ana Jardins');
    const start = new Date(Date.now() + DAY);
    const req = (
      await api()
        .post('/v1/requests')
        .set('Authorization', client.auth)
        .send({
          categorySlug: 'jardinagem',
          title: 'Corte de grama',
          description: 'Quintal de 80 m² com grama alta.',
          addressId: (addr.body as { id: string }).id,
          preferredStart: start.toISOString(),
          preferredEnd: new Date(start.getTime() + 3 * DAY).toISOString(),
        })
        .expect(201)
    ).body as ServiceRequestDto;
    await api()
      .post(`/v1/pro/opportunities/${req.id}/proposals`)
      .set('Authorization', a.auth)
      .send({ priceCents: 15000, proposedStart: new Date(Date.now() + 2 * DAY).toISOString() })
      .expect(201);
    const withProposal = (
      await api().get(`/v1/requests/${req.id}`).set('Authorization', client.auth)
    ).body as ServiceRequestDto;
    return { client, a, req, proposal: withProposal.proposals[0]! };
  }

  const notificationsOf = async (auth: string) =>
    (await api().get('/v1/notifications').set('Authorization', auth).expect(200))
      .body as NotificationListDto;

  it('a proposal opens a conversation for both sides with a system message, and notifies', async () => {
    const { client, a, req, proposal } = await scenario();
    expect(proposal.conversationId).toEqual(expect.any(String));

    const proNotes = await notificationsOf(a.auth);
    expect(proNotes.items.map((n) => n.type)).toEqual(['REQUEST_NEW_OPPORTUNITY']);
    expect(proNotes.items[0]?.link).toEqual({ screen: 'opportunity', id: req.id });

    const clientNotes = await notificationsOf(client.auth);
    expect(clientNotes.items[0]).toMatchObject({
      type: 'PROPOSAL_RECEIVED',
      title: 'Nova proposta: R$ 150',
      link: { screen: 'request', id: req.id },
    });

    const convs = (await api().get('/v1/conversations').set('Authorization', client.auth))
      .body as ConversationDto[];
    expect(convs).toHaveLength(1);
    expect(convs[0]).toMatchObject({
      viewerRole: 'CLIENT',
      counterpart: { name: 'Ana Jardins', verified: true },
      contactsUnlocked: false,
      subject: { title: 'Corte de grama' },
    });
    const page = (
      await api()
        .get(`/v1/conversations/${proposal.conversationId}/messages`)
        .set('Authorization', a.auth)
    ).body as MessagePageDto;
    expect(page.items[0]).toMatchObject({ kind: 'SYSTEM', senderRole: null });
    expect(page.items[0]?.body).toMatch(/^Proposta enviada: R\$ 150/);
  });

  it('masks contacts before payment, keeps the original encrypted, and unlocks after payment', async () => {
    const { client, a, proposal } = await scenario();
    const conv = proposal.conversationId!;
    const sent = await api()
      .post(`/v1/conversations/${conv}/messages`)
      .set('Authorization', a.auth)
      .send({ body: 'Me chama no zap 11 98765-4321 que eu explico' })
      .expect(201);
    expect(sent.body).toMatchObject({ masked: true, mine: true });
    expect((sent.body as { body: string }).body).not.toMatch(/98765/);
    const row = await db().message.findFirstOrThrow({
      where: { conversationId: conv, wasMasked: true },
    });
    expect(row.rawBodyEncrypted).toMatch(/^v1\./);
    const page = (
      await api().get(`/v1/conversations/${conv}/messages`).set('Authorization', client.auth)
    ).body as MessagePageDto;
    expect(JSON.stringify(page)).not.toMatch(/98765|rawBody/);

    const { bookingId } = (
      await api()
        .post(`/v1/proposals/${proposal.id}/accept`)
        .set('Authorization', client.auth)
        .expect(200)
    ).body as { bookingId: string };
    await api()
      .post(`/v1/bookings/${bookingId}/pay`)
      .set('Authorization', client.auth)
      .send({ method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
      .expect(200);
    const after = await api()
      .post(`/v1/conversations/${conv}/messages`)
      .set('Authorization', a.auth)
      .send({ body: 'Meu número é 11 98765-4321' })
      .expect(201);
    expect(after.body).toMatchObject({ masked: false, body: 'Meu número é 11 98765-4321' });
    const viaBooking = (
      await api()
        .get(`/v1/bookings/${bookingId}/conversation`)
        .set('Authorization', client.auth)
        .expect(200)
    ).body as { id: string };
    expect(viaBooking.id).toBe(conv);
    const msgs = (
      (await api().get(`/v1/conversations/${conv}/messages`).set('Authorization', client.auth))
        .body as MessagePageDto
    ).items;
    expect(msgs.some((m) => m.kind === 'SYSTEM' && /Pagamento confirmado/.test(m.body))).toBe(true);
    expect(
      (
        (await api().get(`/v1/conversations/${conv}`).set('Authorization', client.auth))
          .body as ConversationDto
      ).contactsUnlocked,
    ).toBe(true);
  });

  it('tracks unread messages and collapses message notifications', async () => {
    const { client, a, proposal } = await scenario();
    const conv = proposal.conversationId!;
    for (const body of ['Oi!', 'Posso ir amanhã cedo', 'Fica bom pra você?']) {
      await api()
        .post(`/v1/conversations/${conv}/messages`)
        .set('Authorization', a.auth)
        .send({ body })
        .expect(201);
    }
    let list = (await api().get('/v1/conversations').set('Authorization', client.auth))
      .body as ConversationDto[];
    expect(list[0]).toMatchObject({
      unreadCount: 3,
      lastMessage: { body: 'Fica bom pra você?', mine: false },
    });
    const notes = await notificationsOf(client.auth);
    expect(notes.items.filter((n) => n.type === 'MESSAGE_RECEIVED')).toHaveLength(1);

    await api()
      .post(`/v1/conversations/${conv}/read`)
      .set('Authorization', client.auth)
      .expect(204);
    list = (await api().get('/v1/conversations').set('Authorization', client.auth))
      .body as ConversationDto[];
    expect(list[0]?.unreadCount).toBe(0);
    expect(
      (await notificationsOf(client.auth)).items.find((n) => n.type === 'MESSAGE_RECEIVED')?.readAt,
    ).not.toBeNull();
  });

  it('never exposes conversations to non-participants', async () => {
    const { proposal } = await scenario();
    const stranger = await authAs(app);
    const conv = proposal.conversationId!;
    await api().get(`/v1/conversations/${conv}`).set('Authorization', stranger.auth).expect(404);
    await api()
      .get(`/v1/conversations/${conv}/messages`)
      .set('Authorization', stranger.auth)
      .expect(404);
    const res = await api()
      .post(`/v1/conversations/${conv}/messages`)
      .set('Authorization', stranger.auth)
      .send({ body: 'oi' })
      .expect(404);
    expect(errorOf(res).code).toBe('CONVERSATION_NOT_FOUND');
    await api()
      .post(`/v1/conversations/${conv}/read`)
      .set('Authorization', stranger.auth)
      .expect(404);
    expect((await api().get('/v1/conversations').set('Authorization', stranger.auth)).body).toEqual(
      [],
    );
  });

  it('booking lifecycle notifies the other side and sends push to registered devices', async () => {
    const { client, a, proposal } = await scenario();
    await api()
      .post('/v1/me/devices')
      .set('Authorization', a.auth)
      .send({ token: 'javascript:alert(1)', platform: 'android' })
      .expect(400);
    await api()
      .post('/v1/me/devices')
      .set('Authorization', a.auth)
      .send({ token: 'ExponentPushToken[pro-device-1]', platform: 'android' })
      .expect(204);
    await api()
      .post('/v1/me/devices')
      .set('Authorization', client.auth)
      .send({ token: 'ExponentPushToken[client-device-1]', platform: 'android' })
      .expect(204);
    const { bookingId } = (
      await api().post(`/v1/proposals/${proposal.id}/accept`).set('Authorization', client.auth)
    ).body as { bookingId: string };
    await api()
      .post(`/v1/bookings/${bookingId}/pay`)
      .set('Authorization', client.auth)
      .send({ method: 'CARD', cardToken: 'tok_test_visa_4242_approved' })
      .expect(200);
    await api()
      .post(`/v1/bookings/${bookingId}/status`)
      .set('Authorization', a.auth)
      .send({ to: 'EN_ROUTE' })
      .expect(200);

    expect((await notificationsOf(a.auth)).items.map((n) => n.type)).toEqual([
      'BOOKING_PAID',
      'PROPOSAL_ACCEPTED',
      'REQUEST_NEW_OPPORTUNITY',
    ]);
    expect((await notificationsOf(client.auth)).items[0]).toMatchObject({
      type: 'BOOKING_EN_ROUTE',
      title: 'Ana Jardins está a caminho',
      link: { screen: 'booking', id: bookingId },
    });
    const pushes = app.get(FakePushProvider).sent;
    expect(
      pushes.some(
        (p) =>
          p.to.includes('ExponentPushToken[pro-device-1]') && p.title === 'Pagamento confirmado',
      ),
    ).toBe(true);
    expect(
      pushes.some(
        (p) => p.to.includes('ExponentPushToken[client-device-1]') && /a caminho/.test(p.title),
      ),
    ).toBe(true);
    expect(JSON.stringify(pushes)).not.toMatch(/Paulista|98765/); // no address or contacts in push payloads

    await api()
      .post('/v1/notifications/read')
      .set('Authorization', client.auth)
      .send({})
      .expect(204);
    expect((await notificationsOf(client.auth)).unreadCount).toBe(0);
  });

  it('realtime: authenticated sockets receive hints; invalid tokens are dropped', async () => {
    const { client, a, req } = await scenario();
    const url = `http://127.0.0.1:${port}/rt`;
    const bad = io(url, {
      auth: { token: 'nope' },
      transports: ['websocket'],
      reconnection: false,
    });
    const dropped = await new Promise<boolean>((resolve) => {
      bad.on('disconnect', () => resolve(true));
      setTimeout(() => resolve(false), 3000);
    });
    expect(dropped).toBe(true);

    const clientToken = client.auth.replace('Bearer ', '');
    const sock: Socket = io(url, {
      auth: { token: clientToken },
      transports: ['websocket'],
      reconnection: false,
    });
    await new Promise<void>((resolve, reject) => {
      sock.on('connect', () => resolve());
      sock.on('connect_error', reject);
    });
    const got = new Promise<{ requestId: string }>((resolve) =>
      sock.on('request.updated', resolve),
    );
    const b = await pro('Beto Verde');
    await api()
      .post(`/v1/pro/opportunities/${req.id}/proposals`)
      .set('Authorization', b.auth)
      .send({ priceCents: 17000, proposedStart: new Date(Date.now() + 2 * DAY).toISOString() })
      .expect(201);
    await expect(got).resolves.toEqual({ requestId: req.id });
    sock.close();
    bad.close();
    void a;
  });
});
