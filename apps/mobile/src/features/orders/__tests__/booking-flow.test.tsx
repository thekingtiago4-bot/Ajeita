import { type BookingDto } from '@ajeita/shared';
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

const json = (status: number, body: unknown) =>
  Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(body) } as Response);

function booking(over: Partial<BookingDto>): BookingDto {
  return {
    id: 'b1',
    status: 'PENDING_PAYMENT',
    mode: 'SCHEDULED',
    urgent: null,
    recurring: null,
    canMakeRecurring: false,
    multiDay: null,
    category: { slug: 'jardinagem', name: 'Jardineiro', icon: 'Plant' },
    title: 'Corte de grama',
    scheduledStart: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    price: {
      serviceCents: 15000,
      clientFeeCents: 750,
      totalCents: 15750,
      commissionCents: 2250,
      professionalNetCents: 12750,
      platformRevenueCents: 3000,
    },
    address: {
      street: 'Av. Paulista',
      number: '1000',
      complement: null,
      district: 'Bela Vista',
      city: 'São Paulo',
      state: 'SP',
    },
    district: 'Bela Vista',
    client: { firstName: 'Carla' },
    professional: { id: 'p1', displayName: 'Ana Jardins', avatarUrl: null, verified: true },
    viewerRole: 'CLIENT',
    allowedActions: ['PAY', 'CANCEL'],
    cancellationFeeCents: null,
    cancelledBy: null,
    events: [{ toStatus: 'PENDING_PAYMENT', at: new Date().toISOString() }],
    createdAt: new Date().toISOString(),
    ...over,
  };
}

function setup(initial: BookingDto) {
  const mem = jest.requireMock<{ __mem: Map<string, string> }>('expo-secure-store').__mem;
  mem.clear();
  mem.set('ajeita.session.v1', JSON.stringify({ accessToken: 'A', refreshToken: 'R'.repeat(43) }));
  let current = initial;
  const posts: Array<{ url: string; body: unknown }> = [];
  globalThis.fetch = jest.fn((url: string, init?: RequestInit) => {
    if (init?.method === 'POST')
      posts.push({ url, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
    if (url.endsWith('/me'))
      return json(200, {
        id: 'u1',
        phone: '+5511987654321',
        name: 'Carla Souza',
        email: null,
        roles: ['CLIENT'],
        createdAt: '',
      });
    if (url.endsWith('/bookings/b1/pay')) {
      current = {
        ...current,
        status: 'CONFIRMED',
        allowedActions: ['CANCEL'],
        events: [...current.events, { toStatus: 'CONFIRMED', at: new Date().toISOString() }],
      };
      return json(200, current);
    }
    if (url.endsWith('/bookings/b1/cancel')) {
      current = {
        ...current,
        status: 'CANCELLED',
        allowedActions: [],
        cancelledBy: 'CLIENT',
        cancellationFeeCents: 0,
      };
      return json(200, current);
    }
    if (url.endsWith('/bookings/b1')) return json(200, current);
    return json(200, []);
  }) as unknown as typeof fetch;
  return posts;
}

describe('booking screen (router + API contract)', () => {
  it('client pays with the chosen method, then cancels for free (≥ 2h ahead)', async () => {
    const posts = setup(booking({}));
    await renderRouter('./app', { initialUrl: '/booking/b1' });
    expect(await screen.findByText('Aguardando pagamento')).toBeOnTheScreen();
    expect(screen.getByText('R$ 157,50')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cartão de crédito' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Pagar R$ 157,50' }));
    expect(await screen.findByText('Confirmado')).toBeOnTheScreen();
    expect(posts.find((p) => p.url.endsWith('/pay'))?.body).toEqual({ method: 'CARD' });

    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar agendamento' }));
    expect(screen.getByText(/Sem custo: você recebe o valor integral de volta/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByText('Cancelado')).toBeOnTheScreen();
  });

  it('professional sees net payout and no street before payment', async () => {
    setup(
      booking({
        viewerRole: 'PROFESSIONAL',
        allowedActions: [],
        address: null,
      }),
    );
    await renderRouter('./app', { initialUrl: '/booking/b1' });
    expect(await screen.findByText('Aguardando pagamento do cliente')).toBeOnTheScreen();
    expect(screen.getByText('Você recebe')).toBeOnTheScreen();
    expect(screen.getByText('R$ 127,50')).toBeOnTheScreen();
    expect(screen.getByText('Endereço completo liberado após o pagamento')).toBeOnTheScreen();
    expect(screen.queryByText(/Paulista/)).toBeNull();
  });
});
