import { type BookingDto, type SearchResultDto, type ServiceRequestDto } from '@ajeita/shared';
import { createDemoApi, DEMO_OTP } from '../mockApi';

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
    expect(booking.status).toBe('CONFIRMED');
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
});
