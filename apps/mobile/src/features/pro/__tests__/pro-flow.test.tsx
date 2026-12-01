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

const checklist = (done: boolean) =>
  (['identity', 'services', 'area', 'documents'] as const).map((key) => ({
    key,
    done,
    missing: done ? [] : ['x'],
  }));

function profile(status: string, done = false) {
  return {
    id: 'p1',
    status,
    displayName: 'Josué',
    bio: null,
    cpfLast4: null,
    birthDate: null,
    categories: [
      {
        slug: 'jardinagem',
        name: 'Jardineiro',
        yearsExperience: 3,
        requiresBackgroundCheck: false,
      },
    ],
    baseLocation: null,
    serviceRadiusKm: 10,
    documents: { DOCUMENT: false, SELFIE: false, BACKGROUND_CHECK: false },
    rejectionReason: null,
    verifiedAt: null,
    checklist: checklist(done),
  };
}

function setup(opts: {
  roles: string[];
  pro: ReturnType<typeof profile> | null;
  bookingsAfterFirstCall?: unknown[];
}) {
  let bookingCalls = 0;
  const mem = jest.requireMock<{ __mem: Map<string, string> }>('expo-secure-store').__mem;
  mem.clear();
  mem.set('ajeita.session.v1', JSON.stringify({ accessToken: 'A', refreshToken: 'R'.repeat(43) }));
  let current = opts.pro;
  globalThis.fetch = jest.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (url.endsWith('/me'))
      return json(200, {
        id: 'u1',
        phone: '+5511987654321',
        name: 'Josué Andrade',
        email: null,
        roles: opts.roles,
        createdAt: '',
      });
    if (url.endsWith('/pro/profile') && method === 'GET') {
      return current
        ? json(200, current)
        : json(404, { error: { code: 'PRO_PROFILE_NOT_FOUND', message: '' } });
    }
    if (url.endsWith('/pro/profile') && method === 'POST') {
      current = profile('DRAFT');
      return json(200, current);
    }
    if (url.endsWith('/pro/availability')) return json(200, []);
    if (url.endsWith('/pro/packages')) return json(200, []);
    if (url.includes('/bookings'))
      return json(200, bookingCalls++ === 0 ? [] : (opts.bookingsAfterFirstCall ?? []));
    if (url.includes('/pro/opportunities')) return json(200, []);
    if (url.endsWith('/me/addresses') || url.endsWith('/catalog/categories')) return json(200, []);
    return json(404, { error: { code: 'NOT_FOUND', message: '' } });
  }) as unknown as typeof fetch;
}

describe('professional flows (router + API contract)', () => {
  it('starts the professional sign-up from the account tab', async () => {
    setup({ roles: ['CLIENT'], pro: null });
    await renderRouter('./app', { initialUrl: '/account' });
    await fireEvent.press(await screen.findByRole('button', { name: /Quero trabalhar no Ajeita/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Começar cadastro' }));
    expect(await screen.findByText('Seu cadastro profissional')).toBeOnTheScreen();
    expect(screen.getByText('0 de 4 etapas concluídas')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Enviar para análise' })).toBeDisabled();
  });

  it('shows the review status while pending', async () => {
    setup({ roles: ['CLIENT'], pro: profile('PENDING_REVIEW', true) });
    await renderRouter('./app', { initialUrl: '/become-pro/hub' });
    expect(await screen.findByText('Cadastro em análise')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Enviar para análise' })).toBeNull();
  });

  it('approved professionals switch to pro mode and back', async () => {
    setup({ roles: ['CLIENT', 'PROFESSIONAL'], pro: profile('APPROVED', true) });
    await renderRouter('./app', { initialUrl: '/account' });
    await fireEvent.press(await screen.findByRole('button', { name: /Modo profissional/ }));
    expect(await screen.findByText(/Olá, Josué/)).toBeOnTheScreen();
    expect(await screen.findByText('Nenhum serviço agendado')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Perfil'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Voltar ao modo cliente' }));
    expect(await screen.findByText(/O que vamos ajeitar hoje\?/)).toBeOnTheScreen();
  });

  it('clients without the PROFESSIONAL role never see pro mode', async () => {
    setup({ roles: ['CLIENT'], pro: profile('PENDING_REVIEW', true) });
    await renderRouter('./app', { initialUrl: '/account' });
    expect(await screen.findByText('Cadastro profissional em análise')).toBeOnTheScreen();
    expect(screen.queryByText('Modo profissional')).toBeNull();
  });

  it('agenda refetches when the tab regains focus (regression: stale empty agenda)', async () => {
    const booking = {
      id: 'b1',
      status: 'CONFIRMED',
      mode: 'SCHEDULED',
      category: { slug: 'jardinagem', name: 'Jardineiro', icon: 'Plant' },
      title: 'Corte de grama',
      scheduledStart: new Date(Date.now() + 86_400_000).toISOString(),
      price: {
        serviceCents: 16000,
        clientFeeCents: 800,
        totalCents: 16800,
        commissionCents: 2400,
        professionalNetCents: 13600,
        platformRevenueCents: 3200,
      },
      address: null,
      district: 'Bela Vista',
      client: { firstName: 'Carla' },
      professional: { id: 'p1', displayName: 'Josué', avatarUrl: null, verified: true },
      viewerRole: 'PROFESSIONAL',
      allowedActions: ['EN_ROUTE'],
      cancellationFeeCents: null,
      cancelledBy: null,
      events: [],
      createdAt: new Date().toISOString(),
    };
    setup({
      roles: ['CLIENT', 'PROFESSIONAL'],
      pro: profile('APPROVED', true),
      bookingsAfterFirstCall: [booking],
    });
    await renderRouter('./app', { initialUrl: '/account' });
    await fireEvent.press(await screen.findByRole('button', { name: /Modo profissional/ }));
    expect(await screen.findByText('Nenhum serviço agendado')).toBeOnTheScreen();
    // Time passes while the professional uses another tab.
    const later = Date.now() + 5000;
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(later);
    await fireEvent.press(screen.getByLabelText('Pedidos'));
    await fireEvent.press(screen.getByLabelText('Agenda'));
    expect(await screen.findByText('Corte de grama')).toBeOnTheScreen();
    nowSpy.mockRestore();
  });
});
