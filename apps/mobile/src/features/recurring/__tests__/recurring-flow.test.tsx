import { type BookingDto, type RecurringPlanDto } from '@ajeita/shared';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

jest.mock('expo-secure-store', () => {
  const mem = new Map<string, string>();
  return {
    __mem: mem,
    getItemAsync: jest.fn((k: string) => Promise.resolve(mem.get(k) ?? null)),
    setItemAsync: jest.fn((k: string, v: string) => {
      mem.set(k, v);
      return Promise.resolve();
    }),
    deleteItemAsync: jest.fn((k: string) => {
      mem.delete(k);
      return Promise.resolve();
    }),
  };
});
jest.mock('expo-font', () => ({
  ...jest.requireActual<object>('expo-font'),
  useFonts: () => [true, null],
}));
jest.mock('expo-location', () => ({
  PermissionStatus: { GRANTED: 'granted' },
  Accuracy: { High: 6, Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'granted' })),
  getCurrentPositionAsync: jest.fn(() =>
    Promise.resolve({ coords: { latitude: -23.5614, longitude: -46.6559 } }),
  ),
  reverseGeocodeAsync: jest.fn(() =>
    Promise.resolve([{ street: 'Av. Paulista', streetNumber: '1000' }]),
  ),
}));

const json = (status: number, body: unknown) =>
  Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(body) } as Response);

type Route = (method: string, url: string, body: unknown) => Promise<Response> | null;

function setup(roles: string[], route: Route) {
  const mem = jest.requireMock<{ __mem: Map<string, string> }>('expo-secure-store').__mem;
  mem.clear();
  if (roles.includes('PROFESSIONAL')) mem.set('ajeita.mode.v1', 'pro');
  mem.set('ajeita.session.v1', JSON.stringify({ accessToken: 'A', refreshToken: 'R'.repeat(43) }));
  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  globalThis.fetch = jest.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, url, body });
    const r = route(method, url, body);
    if (r) return r;
    if (url.endsWith('/me'))
      return json(200, {
        id: 'u1',
        phone: '+5511987654321',
        name: 'Carla Souza',
        email: null,
        roles,
        createdAt: '',
      });
    if (url.endsWith('/notifications')) return json(200, { items: [], unreadCount: 0 });
    return json(200, []);
  }) as unknown as typeof fetch;
  return calls;
}

const DAY = 86_400_000;

function booking(over: Partial<BookingDto> = {}): BookingDto {
  return {
    id: 'b1',
    status: 'COMPLETED',
    mode: 'SCHEDULED',
    urgent: null,
    recurring: null,
    canMakeRecurring: true,
    multiDay: null,
    pendingPayment: null,
    payments: [],
    autoReleaseAt: null,
    category: { slug: 'diarista', name: 'Diarista', icon: 'Broom' },
    title: 'Faxina completa',
    scheduledStart: new Date(Date.now() - 2 * DAY).toISOString(),
    price: {
      serviceCents: 18000,
      clientFeeCents: 900,
      totalCents: 18900,
      commissionCents: 2700,
      professionalNetCents: 15300,
      platformRevenueCents: 3600,
    },
    address: null,
    district: 'Bela Vista',
    client: { firstName: 'Carla' },
    professional: { id: 'p1', displayName: 'Joana Lima', avatarUrl: null, verified: true },
    viewerRole: 'CLIENT',
    allowedActions: [],
    cancellationFeeCents: null,
    cancelledBy: null,
    events: [{ toStatus: 'COMPLETED', at: new Date().toISOString() }],
    createdAt: new Date().toISOString(),
    ...over,
  };
}

const soon = new Date(Date.now() + 5 * DAY).toISOString();
const later = new Date(Date.now() + 12 * DAY).toISOString();

function plan(over: Partial<RecurringPlanDto> = {}): RecurringPlanDto {
  return {
    id: 'r1',
    status: 'ACTIVE',
    frequency: 'WEEKLY',
    label: 'Toda semana · terça-feira às 9h',
    title: 'Faxina completa',
    category: { slug: 'diarista', name: 'Diarista', icon: 'Broom' },
    price: { serviceCents: 18000, totalCents: 18900 },
    addressLabel: 'Av. Paulista, 1000',
    district: 'Bela Vista',
    professional: { id: 'p1', displayName: 'Joana Lima', avatarUrl: null },
    client: { firstName: 'Carla' },
    viewerRole: 'CLIENT',
    sourceBookingId: 'b1',
    createdAt: new Date().toISOString(),
    upcoming: [
      {
        start: soon,
        state: 'BOOKED',
        bookingId: 'b2',
        bookingStatus: 'PENDING_PAYMENT',
        canSkip: true,
        canDecline: false,
      },
      {
        start: later,
        state: 'PLANNED',
        bookingId: null,
        bookingStatus: null,
        canSkip: true,
        canDecline: false,
      },
    ],
    allowedActions: ['PAUSE', 'CANCEL'],
    ...over,
  };
}

describe('recurring plan', () => {
  it('client turns a completed booking into a plan every 15 days', async () => {
    const calls = setup(['CLIENT'], (method, url) => {
      if (url.endsWith('/recurring-plans') && method === 'POST')
        return json(
          201,
          plan({ frequency: 'BIWEEKLY', label: 'A cada 15 dias · terça-feira às 9h' }),
        );
      if (url.endsWith('/recurring-plans/r1'))
        return json(
          200,
          plan({ frequency: 'BIWEEKLY', label: 'A cada 15 dias · terça-feira às 9h' }),
        );
      if (url.endsWith('/bookings/b1')) return json(200, booking());
      return null;
    });
    await renderRouter('./app', { initialUrl: '/booking/b1' });
    expect(await screen.findByText('Repetir este serviço')).toBeOnTheScreen();
    expect(screen.getAllByText(/^[a-zà-ú]{3}\., /).length).toBeGreaterThanOrEqual(3);
    await fireEvent.press(screen.getByText('A cada 15 dias'));
    await fireEvent.press(screen.getByRole('button', { name: 'Criar plano' }));
    expect(await screen.findByText('A cada 15 dias · terça-feira às 9h')).toBeOnTheScreen();
    expect(
      calls.find((c) => c.method === 'POST' && c.url.endsWith('/recurring-plans'))?.body,
    ).toEqual({
      bookingId: 'b1',
      frequency: 'BIWEEKLY',
    });
  });

  it('an occurrence links back to its plan; no repeat card there', async () => {
    setup(['CLIENT'], (_m, url) => {
      if (url.endsWith('/bookings/b2'))
        return json(
          200,
          booking({
            id: 'b2',
            status: 'PENDING_PAYMENT',
            canMakeRecurring: false,
            recurring: { planId: 'r1', label: 'Toda semana · terça-feira às 9h' },
            allowedActions: ['PAY', 'CANCEL'],
          }),
        );
      return null;
    });
    await renderRouter('./app', { initialUrl: '/booking/b2' });
    expect(await screen.findByText('Parte do seu plano')).toBeOnTheScreen();
    expect(screen.queryByText('Repetir este serviço')).toBeNull();
  });

  it('client skips a date and pauses the plan', async () => {
    let current = plan();
    const calls = setup(['CLIENT'], (method, url) => {
      if (url.endsWith('/recurring-plans/r1/skip') && method === 'POST') {
        current = plan({
          upcoming: [
            {
              ...plan().upcoming[0]!,
              state: 'SKIPPED',
              canSkip: false,
              bookingStatus: 'CANCELLED',
            },
            plan().upcoming[1]!,
          ],
        });
        return json(200, current);
      }
      if (url.endsWith('/recurring-plans/r1/pause') && method === 'POST') {
        current = plan({ status: 'PAUSED', upcoming: [], allowedActions: ['RESUME', 'CANCEL'] });
        return json(200, current);
      }
      if (url.endsWith('/recurring-plans/r1')) return json(200, current);
      return null;
    });
    await renderRouter('./app', { initialUrl: '/recurring/r1' });
    expect(await screen.findByText('Faxina completa')).toBeOnTheScreen();
    expect(screen.getByText('Aguardando pagamento')).toBeOnTheScreen();
    const skipButtons = screen.getAllByRole('button', { name: /^Pular / });
    await fireEvent.press(skipButtons[0]!);
    expect(await screen.findByText('Você pulou')).toBeOnTheScreen();
    expect(calls.find((c) => c.url.endsWith('/skip'))?.body).toEqual({ start: soon });
    await fireEvent.press(screen.getByRole('button', { name: 'Pausar plano' }));
    expect(await screen.findByText('Pausado')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Retomar plano' })).toBeOnTheScreen();
  });

  it('professional declines a far date and ends the plan after confirming', async () => {
    const proPlan = (over: Partial<RecurringPlanDto> = {}) =>
      plan({
        viewerRole: 'PROFESSIONAL',
        addressLabel: null,
        allowedActions: ['END'],
        upcoming: [
          { ...plan().upcoming[0]!, canSkip: false, canDecline: false },
          { ...plan().upcoming[1]!, canSkip: false, canDecline: true },
        ],
        ...over,
      });
    const calls = setup(['CLIENT', 'PROFESSIONAL'], (method, url) => {
      if (url.endsWith('/recurring-plans/r1/end') && method === 'POST')
        return json(200, proPlan({ status: 'CANCELLED', allowedActions: [], upcoming: [] }));
      if (url.endsWith('/recurring-plans/r1/decline') && method === 'POST')
        return json(200, proPlan());
      if (url.endsWith('/recurring-plans/r1')) return json(200, proPlan());
      return null;
    });
    await renderRouter('./app', { initialUrl: '/recurring/r1' });
    expect(await screen.findByText('Cliente: Carla')).toBeOnTheScreen();
    const decline = screen.getAllByRole('button', { name: /^Não posso em / });
    expect(decline).toHaveLength(1);
    await fireEvent.press(decline[0]!);
    expect(calls.find((c) => c.url.endsWith('/decline'))?.body).toEqual({ start: later });
    await fireEvent.press(screen.getByRole('button', { name: 'Encerrar plano' }));
    expect(screen.getByText(/Datas a partir de 7 dias são canceladas/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Encerrar' }));
    expect(await screen.findByText('Encerrado')).toBeOnTheScreen();
  });
});
