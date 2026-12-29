import {
  type BookingDto,
  type ConversationDto,
  type MessageDto,
  type MessagePageDto,
  type NotificationListDto,
  type OpportunityDto,
  type SearchResultDto,
  type ServiceRequestDto,
  type DispatchOfferDto,
  type PresenceDto,
  type RecurringPlanDto,
  type TrackingDto,
  type UrgentCallDto,
  type UrgentQuoteDto,
} from '@ajeita/shared';
import { createDemoApi, DEMO_OTP } from '../mockApi';

const CARD = { method: 'CARD', cardToken: 'tok_test_visa_4242_approved' } as const;

describe('demo API (public showcase)', () => {
  let clock = 1_800_000_000_000;
  let spy: jest.SpyInstance<number, []>;
  beforeEach(() => {
    spy = jest.spyOn(Date, 'now').mockImplementation(() => clock);
  });
  afterEach(() => spy.mockRestore());

  const call = async <T>(
    api: ReturnType<typeof createDemoApi>,
    method: string,
    path: string,
    body?: unknown,
  ) => {
    const res = await api(`https://demo.ajeita.local/v1${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as T };
  };

  it('runs the whole client story: sign-up → search → request → proposals over time → hire → pay → progress → confirm', async () => {
    const api = createDemoApi();
    expect(
      (await call(api, 'POST', '/auth/otp/verify', { phone: '11987654321', code: '000000' }))
        .status,
    ).toBe(401);
    expect(
      (await call(api, 'POST', '/auth/otp/verify', { phone: '11987654321', code: DEMO_OTP }))
        .status,
    ).toBe(422);
    expect(
      (
        await call(api, 'POST', '/auth/otp/verify', {
          phone: '11987654321',
          code: DEMO_OTP,
          name: 'Carla',
          acceptTerms: true,
        })
      ).status,
    ).toBe(200);

    const search = await call<SearchResultDto>(
      api,
      'GET',
      '/search/professionals?lat=-23.5614&lng=-46.6559&category=jardinagem&sort=relevance',
    );
    expect(search.body.total).toBeGreaterThanOrEqual(1);

    const req = await call<ServiceRequestDto>(api, 'POST', '/requests', {
      categorySlug: 'jardinagem',
      title: 'Grama',
      description: 'Cortar a grama do quintal.',
      addressId: 'addr-1',
      preferredStart: new Date(clock + 86_400_000).toISOString(),
      preferredEnd: new Date(clock + 3 * 86_400_000).toISOString(),
    });
    expect(req.body.proposals).toHaveLength(0);
    clock += 20_000; // proposals arrive at +4s, +9s, +15s
    const withProposals = await call<ServiceRequestDto>(api, 'GET', `/requests/${req.body.id}`);
    expect(withProposals.body.proposals.length).toBeGreaterThanOrEqual(2);

    const accepted = await call<{ bookingId: string }>(
      api,
      'POST',
      `/proposals/${withProposals.body.proposals[0]!.id}/accept`,
    );
    let booking = (
      await call<BookingDto>(api, 'POST', `/bookings/${accepted.body.bookingId}/pay`, {
        method: 'PIX',
      })
    ).body;
    // Pix: an open copy-and-paste code first; a repeated tap shows the same one.
    expect(booking.status).toBe('PENDING_PAYMENT');
    const pix = booking.pendingPayment!;
    expect(pix).toMatchObject({ method: 'PIX', status: 'PENDING', sandbox: true });
    expect(pix.amountCents).toBe(booking.price.totalCents);
    expect(pix.pix!.copyPaste).toMatch(/^000201/);
    const again = await call<BookingDto>(api, 'POST', `/bookings/${booking.id}/pay`, {
      method: 'PIX',
    });
    expect(again.body.pendingPayment!.id).toBe(pix.id);
    expect((await call(api, 'POST', `/sandbox/payments/${pix.id}/pay-pix`)).status).toBe(200);
    booking = (await call<BookingDto>(api, 'GET', `/bookings/${booking.id}`)).body;
    expect(booking.status).toBe('CONFIRMED');
    expect(booking.pendingPayment).toBeNull();
    expect(booking.payments.map((p) => p.status)).toEqual(['CAPTURED']);
    expect(booking.price.totalCents).toBe(
      booking.price.serviceCents + booking.price.clientFeeCents,
    );

    clock += 30_000; // professional moves the job along
    booking = (await call<BookingDto>(api, 'GET', `/bookings/${booking.id}`)).body;
    expect(booking.status).toBe('AWAITING_CONFIRMATION');
    booking = (await call<BookingDto>(api, 'POST', `/bookings/${booking.id}/confirm`)).body;
    expect(booking.status).toBe('COMPLETED');
    expect(booking.events.map((e) => e.toStatus)).toEqual([
      'PENDING_PAYMENT',
      'CONFIRMED',
      'EN_ROUTE',
      'IN_PROGRESS',
      'AWAITING_CONFIRMATION',
      'COMPLETED',
    ]);
  }, 30_000);

  it('professional side: proposal is accepted by the fictional client and lands in the agenda', async () => {
    const api = createDemoApi();
    await call(api, 'POST', '/auth/otp/verify', {
      phone: '11987654321',
      code: DEMO_OTP,
      name: 'Ana',
      acceptTerms: true,
    });
    await call(api, 'POST', '/pro/opportunities/opp-3/proposals', {
      priceCents: 18000,
      proposedStart: new Date(clock + 86_400_000).toISOString(),
    });
    clock += 15_000;
    const agenda = await call<BookingDto[]>(api, 'GET', '/bookings?as=pro');
    expect(agenda.body).toHaveLength(1);
    expect(agenda.body[0]).toMatchObject({
      status: 'CONFIRMED',
      viewerRole: 'PROFESSIONAL',
      allowedActions: ['EN_ROUTE', 'IN_PROGRESS', 'CANCEL'],
    });
    expect(agenda.body[0]?.price.professionalNetCents).toBeLessThan(18000);
  }, 30_000);

  it('chat: masks contacts until payment, the professional replies, notifications track it', async () => {
    const api = createDemoApi();
    await call(api, 'POST', '/auth/otp/verify', {
      phone: '11987654321',
      code: DEMO_OTP,
      name: 'Carla',
      acceptTerms: true,
    });
    const req = await call<ServiceRequestDto>(api, 'POST', '/requests', {
      categorySlug: 'jardinagem',
      title: 'Grama',
      description: 'Cortar a grama do quintal.',
      addressId: 'addr-1',
      preferredStart: new Date(clock + 86_400_000).toISOString(),
      preferredEnd: new Date(clock + 3 * 86_400_000).toISOString(),
    });
    clock += 20_000;
    const r = (await call<ServiceRequestDto>(api, 'GET', `/requests/${req.body.id}`)).body;
    const proposal = r.proposals[0]!;
    const convId = proposal.conversationId!;

    const inbox = (await call<ConversationDto[]>(api, 'GET', '/conversations')).body;
    expect(inbox.find((c) => c.id === convId)).toMatchObject({
      viewerRole: 'CLIENT',
      contactsUnlocked: false,
      unreadCount: 1,
    });
    const notes = (await call<NotificationListDto>(api, 'GET', '/notifications')).body;
    expect(notes.items.some((n) => n.type === 'PROPOSAL_RECEIVED')).toBe(true);

    const sent = await call<MessageDto>(api, 'POST', `/conversations/${convId}/messages`, {
      body: 'Me liga no 11 98765-4321',
    });
    expect(sent.status).toBe(201);
    expect(sent.body.masked).toBe(true);
    expect(sent.body.body).not.toContain('98765');

    clock += 4_000; // reply arrives
    let page = (await call<MessagePageDto>(api, 'GET', `/conversations/${convId}/messages`)).body;
    expect(page.items.at(-1)).toMatchObject({ mine: false, kind: 'TEXT' });
    expect(page.items[0]?.kind).toBe('SYSTEM');
    expect((await call(api, 'POST', `/conversations/${convId}/read`)).status).toBe(204);
    expect(
      (await call<ConversationDto>(api, 'GET', `/conversations/${convId}`)).body.unreadCount,
    ).toBe(0);

    const { bookingId } = (
      await call<{ bookingId: string }>(api, 'POST', `/proposals/${proposal.id}/accept`)
    ).body;
    // Declined test card → 402 with a clear message; an approved one confirms.
    const declined = await call(api, 'POST', `/bookings/${bookingId}/pay`, {
      method: 'CARD',
      cardToken: 'tok_test_visa_0002_declined',
    });
    expect(declined.status).toBe(402);
    expect(JSON.stringify(declined.body)).toMatch(/CARD_DECLINED/);
    await call(api, 'POST', `/bookings/${bookingId}/pay`, CARD);
    expect(
      (await call<{ id: string }>(api, 'GET', `/bookings/${bookingId}/conversation`)).body.id,
    ).toBe(convId);
    const after = await call<MessageDto>(api, 'POST', `/conversations/${convId}/messages`, {
      body: 'Meu número é 11 98765-4321',
    });
    expect(after.body.masked).toBe(false);
    page = (await call<MessagePageDto>(api, 'GET', `/conversations/${convId}/messages`)).body;
    expect(page.items.some((m) => m.body.startsWith('Pagamento confirmado'))).toBe(true);

    await call(api, 'POST', '/notifications/read', {});
    expect((await call<NotificationListDto>(api, 'GET', '/notifications')).body.unreadCount).toBe(
      0,
    );
  }, 30_000);

  it('professional chat: proposal opens a conversation that unlocks when the client pays', async () => {
    const api = createDemoApi();
    await call(api, 'POST', '/auth/otp/verify', {
      phone: '11987654321',
      code: DEMO_OTP,
      name: 'Ana',
      acceptTerms: true,
    });
    const opp = (
      await call<OpportunityDto>(api, 'POST', '/pro/opportunities/opp-3/proposals', {
        priceCents: 18000,
        proposedStart: new Date(clock + 86_400_000).toISOString(),
        message: 'Levo a furadeira.',
      })
    ).body;
    const convId = opp.myProposal!.conversationId!;
    let conv = (await call<ConversationDto>(api, 'GET', `/conversations/${convId}`)).body;
    expect(conv).toMatchObject({ viewerRole: 'PROFESSIONAL', contactsUnlocked: false });
    expect(conv.counterpart.name).toBe('Helena');
    clock += 15_000;
    conv = (await call<ConversationDto>(api, 'GET', `/conversations/${convId}`)).body;
    expect(conv.contactsUnlocked).toBe(true);
    expect(conv.subject.bookingId).not.toBeNull();
    const types = (await call<NotificationListDto>(api, 'GET', '/notifications')).body.items.map(
      (n) => n.type,
    );
    expect(types).toEqual(expect.arrayContaining(['PROPOSAL_ACCEPTED', 'BOOKING_PAID']));
  }, 30_000);

  async function signedIn() {
    const api = createDemoApi();
    await call(api, 'POST', '/auth/otp/verify', {
      phone: '11987654321',
      code: DEMO_OTP,
      name: 'Carla',
      acceptTerms: true,
    });
    return api;
  }
  const here = { lat: -23.5614, lng: -46.6559 };

  it('urgent call: price range, searching, then a nearby pro accepts and the booking starts paid', async () => {
    const api = await signedIn();
    const q = await call<UrgentQuoteDto>(api, 'POST', '/urgent/quote', {
      categorySlug: 'borracheiro',
      pickup: here,
    });
    expect(q.status).toBe(200);
    expect(q.body.minCents).toBeLessThan(q.body.maxCents);
    const tow = await call(api, 'POST', '/urgent/quote', { categorySlug: 'guincho', pickup: here });
    expect(tow.status).toBe(400);

    const created = await call<UrgentCallDto>(api, 'POST', '/urgent', {
      categorySlug: 'borracheiro',
      pickup: here,
      pickupLabel: 'Av. Paulista, 1000',
      method: 'PIX',
    });
    expect(created.body.status).toBe('SEARCHING');
    expect(created.body.radiusKm).toBe(3);
    const dup = await call(api, 'POST', '/urgent', {
      categorySlug: 'borracheiro',
      pickup: here,
      pickupLabel: 'x',
      method: 'PIX',
    });
    expect(dup.status).toBe(409);

    clock += 10_000;
    const after = await call<UrgentCallDto>(api, 'GET', `/urgent/${created.body.id}`);
    expect(after.body.status).toBe('ASSIGNED');
    const b = await call<BookingDto>(api, 'GET', `/bookings/${after.body.bookingId ?? ''}`);
    expect(b.body.mode).toBe('URGENT');
    expect(b.body.status).toBe('CONFIRMED');
    expect(b.body.urgent?.pickupLabel).toBe('Av. Paulista, 1000');
    expect(b.body.price.serviceCents).toBe(created.body.quote.estimateCents);
  });

  it('urgent call cancelled while searching costs nothing', async () => {
    const api = await signedIn();
    const c = await call<UrgentCallDto>(api, 'POST', '/urgent', {
      categorySlug: 'chaveiro-auto',
      pickup: here,
      pickupLabel: 'Rua Augusta',
      method: 'CARD',
    });
    const res = await call<UrgentCallDto>(api, 'POST', `/urgent/${c.body.id}/cancel`);
    expect(res.body.status).toBe('CANCELLED');
    clock += 20_000;
    expect((await call<UrgentCallDto>(api, 'GET', `/urgent/${c.body.id}`)).body.status).toBe(
      'CANCELLED',
    );
  });

  it('pro goes online, receives a call and accepts it', async () => {
    const api = await signedIn();
    const p = await call<PresenceDto>(api, 'GET', '/pro/presence');
    expect(p.body.urgentCategories).toContain('borracheiro');
    expect((await call(api, 'PUT', '/pro/presence', { online: true })).status).toBe(400);
    await call(api, 'PUT', '/pro/presence', { online: true, location: here });
    expect((await call<DispatchOfferDto[]>(api, 'GET', '/pro/dispatch/offers')).body).toHaveLength(
      0,
    );
    clock += 7_000;
    const offers = await call<DispatchOfferDto[]>(api, 'GET', '/pro/dispatch/offers');
    expect(offers.body).toHaveLength(1);
    const o = offers.body[0]!;
    expect(o.professionalNetCents).toBeLessThan(o.estimateCents);
    const acc = await call<{ bookingId: string }>(
      api,
      'POST',
      `/pro/dispatch/offers/${o.id}/accept`,
    );
    expect(acc.status).toBe(200);
    const b = await call<BookingDto>(api, 'GET', `/bookings/${acc.body.bookingId}`);
    expect(b.body.viewerRole).toBe('PROFESSIONAL');
    expect(b.body.allowedActions).toContain('EN_ROUTE');
    // A second accept of the same call is refused.
    expect((await call(api, 'POST', `/pro/dispatch/offers/${o.id}/accept`)).status).toBe(409);
  });

  it('an unanswered call expires after 30 s and a new one comes later', async () => {
    const api = await signedIn();
    await call(api, 'PUT', '/pro/presence', { online: true, location: here });
    clock += 7_000;
    expect((await call<DispatchOfferDto[]>(api, 'GET', '/pro/dispatch/offers')).body).toHaveLength(
      1,
    );
    clock += 31_000;
    expect((await call<DispatchOfferDto[]>(api, 'GET', '/pro/dispatch/offers')).body).toHaveLength(
      0,
    );
    clock += 21_000;
    await call(api, 'GET', '/pro/presence'); // any request advances the story
    expect((await call<DispatchOfferDto[]>(api, 'GET', '/pro/dispatch/offers')).body).toHaveLength(
      1,
    );
  });

  it('urgent client story: live approach, price above the cap needs approval, then finishing', async () => {
    const api = await signedIn();
    const c = await call<UrgentCallDto>(api, 'POST', '/urgent', {
      categorySlug: 'borracheiro',
      pickup: here,
      pickupLabel: 'Av. Paulista, 1000',
      method: 'PIX',
    });
    clock += 10_000;
    const id = (await call<UrgentCallDto>(api, 'GET', `/urgent/${c.body.id}`)).body.bookingId ?? '';
    const track = async () =>
      (await call<TrackingDto>(api, 'GET', `/bookings/${id}/tracking`)).body;
    const t0 = await track();
    expect(t0.sharing).toBe(true);
    expect(t0.progress).toBe(0);
    clock += 22_000; // en route for ~18 s of 36
    const t1 = await track();
    expect(t1.progress).toBeGreaterThan(0.3);
    expect(t1.distanceM).toBeLessThan(t0.distanceM ?? 0);
    clock += 25_000; // arrived → in progress → +5 s price request
    await call(api, 'GET', `/bookings/${id}`);
    const b = (await call<BookingDto>(api, 'GET', `/bookings/${id}`)).body;
    expect(b.status).toBe('IN_PROGRESS');
    expect((await track()).sharing).toBe(false);
    expect(b.allowedActions).toContain('ANSWER_PRICE');
    const proposed = b.urgent?.priceChange?.proposedCents ?? 0;
    expect(proposed).toBeGreaterThan(b.urgent?.capCents ?? 0);
    const ans = await call<BookingDto>(api, 'POST', `/bookings/${id}/final-price/answer`, {
      approve: false,
    });
    expect(ans.body.price.serviceCents).toBe(b.urgent?.capCents);
    clock += 7_000;
    expect((await call<BookingDto>(api, 'GET', `/bookings/${id}`)).body.status).toBe(
      'AWAITING_CONFIRMATION',
    );
  });

  it('urgent pro story: share position en route, final price above the cap is approved by the client', async () => {
    const api = await signedIn();
    await call(api, 'PUT', '/pro/presence', { online: true, location: here });
    clock += 7_000;
    const o = (await call<DispatchOfferDto[]>(api, 'GET', '/pro/dispatch/offers')).body[0]!;
    const { bookingId } = (
      await call<{ bookingId: string }>(api, 'POST', `/pro/dispatch/offers/${o.id}/accept`)
    ).body;
    expect((await call(api, 'PUT', `/bookings/${bookingId}/location`, here)).status).toBe(204);
    await call(api, 'POST', `/bookings/${bookingId}/status`, { to: 'EN_ROUTE' });
    await call(api, 'POST', `/bookings/${bookingId}/status`, { to: 'IN_PROGRESS' });
    expect((await call(api, 'PUT', `/bookings/${bookingId}/location`, here)).status).toBe(409);
    const b = (await call<BookingDto>(api, 'GET', `/bookings/${bookingId}`)).body;
    expect(b.allowedActions).toContain('SET_FINAL_PRICE');
    const cap = b.urgent?.capCents ?? 0;
    expect(
      (await call(api, 'POST', `/bookings/${bookingId}/final-price`, { priceCents: cap * 2 }))
        .status,
    ).toBe(400);
    const pending = await call<BookingDto>(api, 'POST', `/bookings/${bookingId}/final-price`, {
      priceCents: cap + 500,
      reason: 'Peça extra',
    });
    expect(pending.body.urgent?.priceChange?.proposedCents).toBe(cap + 500);
    expect(
      (await call(api, 'POST', `/bookings/${bookingId}/status`, { to: 'AWAITING_CONFIRMATION' }))
        .status,
    ).toBe(409);
    clock += 6_000;
    const approved = (await call<BookingDto>(api, 'GET', `/bookings/${bookingId}`)).body;
    expect(approved.price.serviceCents).toBe(cap + 500);
    expect(
      (await call(api, 'POST', `/bookings/${bookingId}/status`, { to: 'AWAITING_CONFIRMATION' }))
        .status,
    ).toBe(200);
  });

  it('recurring plan, client story: a confirmed job becomes a weekly plan; skip, pause and resume', async () => {
    const api = await signedIn();
    const req = await call<ServiceRequestDto>(api, 'POST', '/requests', {
      categorySlug: 'jardinagem',
      title: 'Grama',
      description: 'Cortar a grama do quintal.',
      addressId: 'addr-1',
      preferredStart: new Date(clock + 86_400_000).toISOString(),
      preferredEnd: new Date(clock + 3 * 86_400_000).toISOString(),
    });
    clock += 20_000;
    const props = (await call<ServiceRequestDto>(api, 'GET', `/requests/${req.body.id}`)).body;
    const { bookingId } = (
      await call<{ bookingId: string }>(api, 'POST', `/proposals/${props.proposals[0]!.id}/accept`)
    ).body;
    await call(api, 'POST', `/bookings/${bookingId}/pay`, CARD);
    clock += 30_000;
    let done = (await call<BookingDto>(api, 'POST', `/bookings/${bookingId}/confirm`)).body;
    expect(done.canMakeRecurring).toBe(true);

    const plan = (
      await call<RecurringPlanDto>(api, 'POST', '/recurring-plans', {
        bookingId,
        frequency: 'WEEKLY',
      })
    ).body;
    expect(plan.label).toMatch(/^Toda semana · /);
    expect(plan.allowedActions).toEqual(['PAUSE', 'CANCEL']);
    const first = plan.upcoming[0]!;
    expect(new Date(first.start).getTime()).toBe(
      new Date(done.scheduledStart!).getTime() + 7 * 86_400_000,
    );
    expect(first.state).toBe('BOOKED');
    done = (await call<BookingDto>(api, 'GET', `/bookings/${bookingId}`)).body;
    expect(done.canMakeRecurring).toBe(false);
    const occ = (await call<BookingDto>(api, 'GET', `/bookings/${first.bookingId!}`)).body;
    expect(occ.recurring?.planId).toBe(plan.id);
    expect(occ.status).toBe('PENDING_PAYMENT');

    const skipped = (
      await call<RecurringPlanDto>(api, 'POST', `/recurring-plans/${plan.id}/skip`, {
        start: first.start,
      })
    ).body;
    expect(skipped.upcoming[0]!.state).toBe('SKIPPED');
    expect((await call<BookingDto>(api, 'GET', `/bookings/${first.bookingId!}`)).body.status).toBe(
      'CANCELLED',
    );
    expect(
      (
        await call(api, 'POST', `/recurring-plans/${plan.id}/skip`, {
          start: new Date(clock + 3_600_000).toISOString(),
        })
      ).status,
    ).toBe(400);

    const paused = (await call<RecurringPlanDto>(api, 'POST', `/recurring-plans/${plan.id}/pause`))
      .body;
    expect(paused.allowedActions).toEqual(['RESUME', 'CANCEL']);
    const resumed = (
      await call<RecurringPlanDto>(api, 'POST', `/recurring-plans/${plan.id}/resume`)
    ).body;
    expect(resumed.status).toBe('ACTIVE');
    expect((await call<RecurringPlanDto[]>(api, 'GET', '/recurring-plans')).body).toHaveLength(1);
    expect(
      (await call(api, 'POST', '/recurring-plans', { bookingId, frequency: 'MONTHLY' })).status,
    ).toBe(409);
  });

  it('recurring plan, professional story: a fixed client; declining needs 7 days of notice', async () => {
    const api = await signedIn();
    const list = (await call<RecurringPlanDto[]>(api, 'GET', '/recurring-plans?as=pro')).body;
    expect(list).toHaveLength(1);
    const plan = list[0]!;
    expect(plan.client.firstName).toBe('Marina');
    expect(plan.allowedActions).toEqual(['END']);
    const soon = plan.upcoming.find((o) => !o.canDecline)!;
    expect(
      (await call(api, 'POST', `/recurring-plans/${plan.id}/decline`, { start: soon.start }))
        .status,
    ).toBe(409);
    const later = plan.upcoming.find((o) => o.canDecline)!;
    const after = (
      await call<RecurringPlanDto>(api, 'POST', `/recurring-plans/${plan.id}/decline`, {
        start: later.start,
      })
    ).body;
    expect(after.upcoming.find((o) => o.start === later.start)!.state).toBe('DECLINED');
    const ended = (await call<RecurringPlanDto>(api, 'POST', `/recurring-plans/${plan.id}/end`))
      .body;
    expect(ended.status).toBe('CANCELLED');
  });

  it('multi-day job, client story: staged proposal → pay per stage → pro works and delivers → change order → proportional cancel', async () => {
    const api = await signedIn();
    const req = await call<ServiceRequestDto>(api, 'POST', '/requests', {
      categorySlug: 'pintura',
      title: 'Pintar sala e dois quartos',
      description: 'Paredes com algumas manchas de infiltração.',
      addressId: 'addr-1',
      preferredStart: new Date(clock + 86_400_000).toISOString(),
      preferredEnd: new Date(clock + 5 * 86_400_000).toISOString(),
    });
    clock += 20_000;
    const props = (await call<ServiceRequestDto>(api, 'GET', `/requests/${req.body.id}`)).body;
    const staged = props.proposals.find((p) => p.multiDay)!;
    expect(staged.multiDay!.workDays).toBe(5);
    expect(staged.multiDay!.stages.reduce((a, x) => a + x.priceCents, 0)).toBe(staged.priceCents);
    const { bookingId } = (
      await call<{ bookingId: string }>(api, 'POST', `/proposals/${staged.id}/accept`)
    ).body;
    let b = (await call<BookingDto>(api, 'GET', `/bookings/${bookingId}`)).body;
    expect(b.allowedActions).toEqual(['CANCEL']);
    expect((await call(api, 'POST', `/bookings/${bookingId}/pay`, { method: 'PIX' })).status).toBe(
      409,
    );
    const [s1, s2] = b.multiDay!.stages;
    b = (
      await call<BookingDto>(api, 'POST', `/bookings/${bookingId}/stages/pay`, {
        ...CARD,
        stageId: s1!.id,
      })
    ).body;
    expect(b.status).toBe('CONFIRMED');
    clock += 5_000; // fictional pro starts and logs the day
    b = (await call<BookingDto>(api, 'GET', `/bookings/${bookingId}`)).body;
    expect(b.status).toBe('IN_PROGRESS');
    expect(b.multiDay!.daysWorked).toBe(1);
    clock += 11_000; // …and delivers
    b = (await call<BookingDto>(api, 'GET', `/bookings/${bookingId}`)).body;
    expect(b.multiDay!.stages[0]!.allowedActions).toEqual(['CONFIRM', 'DISPUTE']);
    b = (await call<BookingDto>(api, 'POST', `/bookings/${bookingId}/stages/${s1!.id}/confirm`))
      .body;
    expect(b.multiDay!.releasedCents).toBe(b.multiDay!.stages[0]!.totalCents);
    b = (await call<BookingDto>(api, 'POST', `/bookings/${bookingId}/stages/pay`, CARD)).body;
    expect(b.multiDay!.unpaidCents).toBe(0);
    clock += 5_000; // stage 2 starts and the pro asks for a change order
    b = (await call<BookingDto>(api, 'GET', `/bookings/${bookingId}`)).body;
    expect(b.multiDay!.stages[1]!.status).toBe('IN_PROGRESS');
    const co = b.multiDay!.changeOrders[0]!;
    expect(co.status).toBe('PROPOSED');
    b = (
      await call<BookingDto>(api, 'POST', `/bookings/${bookingId}/change-orders/${co.id}/answer`, {
        approve: true,
      })
    ).body;
    expect(b.multiDay!.stages).toHaveLength(4);
    expect(b.multiDay!.workDays).toBe(6);
    expect(
      (
        await call(api, 'POST', `/bookings/${bookingId}/change-orders/${co.id}/answer`, {
          approve: true,
        })
      ).status,
    ).toBe(409);
    b = (await call<BookingDto>(api, 'POST', `/bookings/${bookingId}/cancel`)).body;
    expect(b.status).toBe('CANCELLED');
    expect(b.multiDay!.stages.map((x) => x.status)).toEqual([
      'COMPLETED',
      'REFUNDED',
      'REFUNDED',
      'CANCELLED',
    ]);
    expect(b.cancellationFeeCents).toBe(Math.max(1500, Math.round(s2!.serviceCents * 0.2)));
  });

  it('multi-day job, professional story: send stages → client pays all → start, check-in, deliver → client confirms → change order approved', async () => {
    const api = await signedIn();
    const sent = await call(api, 'POST', '/pro/opportunities/opp-1/proposals', {
      priceCents: 50000,
      proposedStart: new Date(clock + 86_400_000).toISOString(),
      multiDay: {
        workDays: 3,
        stages: [
          { title: 'Elétrica', priceCents: 30000, days: 2 },
          { title: 'Acabamento', priceCents: 20000, days: 1 },
        ],
      },
    });
    expect(sent.status).toBe(201);
    clock += 12_000;
    const list = (await call<BookingDto[]>(api, 'GET', '/bookings?as=pro')).body;
    let b = list.find((x) => x.multiDay)!;
    expect(b.status).toBe('CONFIRMED');
    expect(b.multiDay!.stages.map((x) => x.status)).toEqual(['PAID', 'PAID']);
    const [s1, s2] = b.multiDay!.stages;
    expect((await call(api, 'POST', `/bookings/${b.id}/stages/${s2!.id}/start`)).status).toBe(409);
    b = (await call<BookingDto>(api, 'POST', `/bookings/${b.id}/stages/${s1!.id}/start`)).body;
    expect(b.multiDay!.canCheckIn).toBe(true);
    b = (await call<BookingDto>(api, 'POST', `/bookings/${b.id}/check-in`)).body;
    expect((await call(api, 'POST', `/bookings/${b.id}/check-in`)).status).toBe(409);
    b = (await call<BookingDto>(api, 'POST', `/bookings/${b.id}/check-out`)).body;
    b = (await call<BookingDto>(api, 'POST', `/bookings/${b.id}/stages/${s1!.id}/deliver`)).body;
    clock += 6_000; // fictional client confirms
    b = (await call<BookingDto>(api, 'GET', `/bookings/${b.id}`)).body;
    expect(b.multiDay!.stages[0]!.status).toBe('COMPLETED');
    b = (
      await call<BookingDto>(api, 'POST', `/bookings/${b.id}/change-orders`, {
        description: 'Trocar também o disjuntor',
        deltaCents: 8000,
        extraDays: 0,
      })
    ).body;
    expect(b.multiDay!.canProposeChange).toBe(false);
    clock += 6_000; // approved and paid
    b = (await call<BookingDto>(api, 'GET', `/bookings/${b.id}`)).body;
    expect(b.multiDay!.changeOrders[0]!.status).toBe('APPROVED');
    expect(b.multiDay!.stages[2]).toMatchObject({ status: 'PAID', fromChangeOrder: true });
  });
});
