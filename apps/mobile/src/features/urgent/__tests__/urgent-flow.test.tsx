import {
  type BookingDto,
  type DispatchOfferDto,
  type PresenceDto,
  type TrackingDto,
  type UrgentCallDto,
} from '@ajeita/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Linking } from 'react-native';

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

const call = (over: Partial<UrgentCallDto> = {}): UrgentCallDto => ({
  id: 'u1',
  status: 'SEARCHING',
  category: { slug: 'borracheiro', name: 'Borracheiro', icon: 'Tire' },
  pickupLabel: 'Av. Paulista, 1000',
  destinationLabel: null,
  quote: { estimateCents: 11000, minCents: 9400, maxCents: 12700 },
  wave: 1,
  radiusKm: 6,
  notifiedCount: 4,
  bookingId: null,
  searchEndsAt: new Date(Date.now() + 80_000).toISOString(),
  createdAt: new Date(Date.now() - 40_000).toISOString(),
  ...over,
});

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

describe('urgent call (client)', () => {
  it('shows the search progress and cancels for free', async () => {
    let current = call();
    const calls = setup(['CLIENT'], (method, url) => {
      if (url.endsWith('/urgent/u1/cancel') && method === 'POST') {
        current = call({ status: 'CANCELLED' });
        return json(200, current);
      }
      if (url.endsWith('/urgent/u1')) return json(200, current);
      return null;
    });
    await renderRouter('./app', { initialUrl: '/urgent/u1' });
    expect(await screen.findByText('Procurando quem está mais perto…')).toBeOnTheScreen();
    expect(screen.getByText('Avisamos 4 profissionais num raio de 6 km.')).toBeOnTheScreen();
    expect(screen.getByText('R$ 94 – R$ 127')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar chamado' }));
    expect(await screen.findByText('Chamado cancelado')).toBeOnTheScreen();
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/urgent/u1/cancel'))).toBe(
      true,
    );
  });

  it('tells the client nothing was charged when nobody accepted', async () => {
    setup(['CLIENT'], (_m, url) =>
      url.endsWith('/urgent/u1')
        ? json(200, call({ status: 'NO_PROFESSIONAL', wave: 3, radiusKm: 20 }))
        : null,
    );
    await renderRouter('./app', { initialUrl: '/urgent/u1' });
    expect(await screen.findByText('Ninguém disponível agora')).toBeOnTheScreen();
    expect(screen.getByText(/num raio de 20 km. Nada foi cobrado./)).toBeOnTheScreen();
  });

  it('builds the call from the current location and the quote', async () => {
    const calls = setup(['CLIENT'], (method, url) => {
      if (url.endsWith('/catalog/categories'))
        return json(200, [
          {
            slug: 'borracheiro',
            name: 'Borracheiro',
            description: '',
            icon: 'Tire',
            mode: 'URGENT',
            group: { slug: 'auto', name: 'Auto' },
          },
        ]);
      if (url.endsWith('/urgent/quote'))
        return json(200, {
          estimateCents: 11000,
          minCents: 9400,
          maxCents: 12700,
          pricedKm: 2,
          onlineNearby: 3,
          etaMin: 11,
        });
      if (url.endsWith('/urgent') && method === 'POST') return json(201, call());
      if (url.endsWith('/urgent/u1')) return json(200, call());
      return null;
    });
    await renderRouter('./app', { initialUrl: '/urgent/new?category=borracheiro' });
    expect(await screen.findByText('R$ 94 – R$ 127')).toBeOnTheScreen();
    expect(
      screen.getByText(/3 profissionais online perto de você · chega em cerca de 11 min/),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /Chamar agora · até R\$ 127/ }));
    expect(await screen.findByText('Procurando quem está mais perto…')).toBeOnTheScreen();
    expect(calls.find((c) => c.method === 'POST' && c.url.endsWith('/urgent'))?.body).toMatchObject(
      {
        categorySlug: 'borracheiro',
        pickup: { lat: -23.5614, lng: -46.6559 },
        pickupLabel: 'Av. Paulista, 1000',
        method: 'PIX',
      },
    );
  });
});

describe('urgent call (professional)', () => {
  it('shows an incoming call with the net amount and accepts it', async () => {
    const offer: DispatchOfferDto = {
      id: 'o1',
      requestId: 'u1',
      category: { slug: 'borracheiro', name: 'Borracheiro', icon: 'Tire' },
      note: 'Pneu furado no estacionamento',
      distanceKm: 1.8,
      tripKm: null,
      estimateCents: 11000,
      professionalNetCents: 9350,
      expiresAt: new Date(Date.now() + 25_000).toISOString(),
      createdAt: new Date().toISOString(),
    };
    const presence: PresenceDto = {
      online: true,
      lastLocationAt: new Date().toISOString(),
      urgentCategories: ['borracheiro'],
    };
    const calls = setup(['CLIENT', 'PROFESSIONAL'], (method, url) => {
      if (url.endsWith('/pro/presence')) return json(200, presence);
      if (url.endsWith('/pro/dispatch/offers')) return json(200, [offer]);
      if (url.endsWith('/pro/dispatch/offers/o1/accept') && method === 'POST')
        return json(200, { bookingId: 'b1' });
      return null;
    });
    await renderRouter('./app', { initialUrl: '/agenda' });
    // Pro mode is restored asynchronously; open the Agenda tab explicitly.
    await fireEvent.press(await screen.findByLabelText('Agenda'));
    expect(await screen.findByText('Você está online')).toBeOnTheScreen();
    expect(await screen.findByText('R$ 93,50')).toBeOnTheScreen();
    expect(screen.getByText('A 1,8 km de você')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Aceitar chamado' }));
    expect(
      calls.some((c) => c.method === 'POST' && c.url.endsWith('/pro/dispatch/offers/o1/accept')),
    ).toBe(true);
  });
});

function urgentBooking(
  over: Partial<BookingDto>,
  urgent: Partial<NonNullable<BookingDto['urgent']>> = {},
): BookingDto {
  return {
    id: 'b1',
    status: 'EN_ROUTE',
    mode: 'URGENT',
    urgent: {
      pickupLabel: 'Av. Paulista, 1000',
      destinationLabel: null,
      pickup: { lat: -23.5614, lng: -46.6559 },
      destination: null,
      capCents: 12700,
      finalPriceSet: false,
      priceChange: null,
      ...urgent,
    },
    category: { slug: 'borracheiro', name: 'Borracheiro', icon: 'Tire' },
    title: 'Chamado urgente',
    scheduledStart: new Date().toISOString(),
    price: {
      serviceCents: 11000,
      clientFeeCents: 550,
      totalCents: 11550,
      commissionCents: 1650,
      professionalNetCents: 9350,
      platformRevenueCents: 2200,
    },
    address: null,
    district: null,
    client: { firstName: 'Carla' },
    professional: { id: 'p1', displayName: 'Caio Barros', avatarUrl: null, verified: true },
    recurring: null,
    canMakeRecurring: false,
    multiDay: null,
    pendingPayment: null,
    payments: [],
    autoReleaseAt: null,
    viewerRole: 'CLIENT',
    allowedActions: ['CANCEL'],
    cancellationFeeCents: null,
    cancelledBy: null,
    events: [{ toStatus: 'CONFIRMED', at: new Date().toISOString() }],
    createdAt: new Date().toISOString(),
    ...over,
  };
}

describe('urgent booking (after the accept)', () => {
  it('client follows the professional live and opens the map', async () => {
    const tracking: TrackingDto = {
      sharing: true,
      position: { lat: -23.55, lng: -46.6559 },
      updatedAt: new Date().toISOString(),
      distanceM: 2300,
      etaMin: 12,
      progress: 0.4,
      target: { lat: -23.5614, lng: -46.6559 },
    };
    setup(['CLIENT'], (_m, url) => {
      if (url.endsWith('/bookings/b1/tracking')) return json(200, tracking);
      if (url.endsWith('/bookings/b1')) return json(200, urgentBooking({}));
      return null;
    });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderRouter('./app', { initialUrl: '/booking/b1' });
    expect(
      await screen.findByText('Caio está a 2,3 km · chega em cerca de 12 min'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Caminho até você')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver no mapa' }));
    expect(open).toHaveBeenCalledWith(expect.stringContaining('-23.55'));
    open.mockRestore();
  });

  it('client approves a price above the cap', async () => {
    let current = urgentBooking(
      { status: 'IN_PROGRESS', allowedActions: ['ANSWER_PRICE'] },
      { priceChange: { proposedCents: 13400, reason: 'Câmara de ar trocada' } },
    );
    const calls = setup(['CLIENT'], (method, url) => {
      if (url.endsWith('/final-price/answer') && method === 'POST') {
        current = urgentBooking(
          { status: 'IN_PROGRESS', allowedActions: [] },
          { finalPriceSet: true },
        );
        return json(200, current);
      }
      if (url.endsWith('/bookings/b1')) return json(200, current);
      return null;
    });
    await renderRouter('./app', { initialUrl: '/booking/b1' });
    expect(await screen.findByText('Caio pediu R$ 134')).toBeOnTheScreen();
    expect(screen.getByText('“Câmara de ar trocada”')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Aprovar R$ 134' }));
    expect(calls.find((c) => c.url.endsWith('/final-price/answer'))?.body).toEqual({
      approve: true,
    });
  });

  it('professional sets a final price above the cap with a reason', async () => {
    const calls = setup(['CLIENT', 'PROFESSIONAL'], (method, url) => {
      if (url.endsWith('/final-price') && method === 'POST')
        return json(
          200,
          urgentBooking(
            { viewerRole: 'PROFESSIONAL', status: 'IN_PROGRESS', allowedActions: [] },
            { priceChange: { proposedCents: 13500, reason: 'Peça extra' } },
          ),
        );
      if (url.endsWith('/bookings/b1'))
        return json(
          200,
          urgentBooking({
            viewerRole: 'PROFESSIONAL',
            status: 'IN_PROGRESS',
            allowedActions: ['AWAITING_CONFIRMATION', 'SET_FINAL_PRICE'],
          }),
        );
      return null;
    });
    await renderRouter('./app', { initialUrl: '/booking/b1' });
    const field = await screen.findByLabelText('Valor final');
    await fireEvent.changeText(field, '13500');
    expect(screen.getByLabelText('Motivo para o cliente')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Pedir aprovação do cliente' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Motivo para o cliente'), 'Peça extra');
    await fireEvent.press(screen.getByRole('button', { name: 'Pedir aprovação do cliente' }));
    expect(await screen.findByText(/Aguardando o cliente aprovar R\$ 135/)).toBeOnTheScreen();
    expect(calls.find((c) => c.url.endsWith('/final-price'))?.body).toEqual({
      priceCents: 13500,
      reason: 'Peça extra',
    });
  });

  it('professional on the way shares the position every 10 s', async () => {
    const calls = setup(['CLIENT', 'PROFESSIONAL'], (method, url) => {
      if (url.endsWith('/bookings/b1/location') && method === 'PUT') return json(204, null);
      if (url.endsWith('/bookings/b1'))
        return json(
          200,
          urgentBooking({ viewerRole: 'PROFESSIONAL', allowedActions: ['IN_PROGRESS', 'CANCEL'] }),
        );
      return null;
    });
    await renderRouter('./app', { initialUrl: '/booking/b1' });
    expect(await screen.findByText(/Carla acompanha sua chegada/)).toBeOnTheScreen();
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'PUT' && c.url.endsWith('/bookings/b1/location'))).toBe(
        true,
      ),
    );
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ lat: -23.5614, lng: -46.6559 });
  });
});
