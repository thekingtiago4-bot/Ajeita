import {
  type BookingDto,
  calculatePrice,
  formatBRL,
  type MultiDayDto,
  type OpportunityDto,
  type StageDto,
} from '@ajeita/shared';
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

const opportunity: OpportunityDto = {
  id: 'o1',
  category: { slug: 'pintura', name: 'Pintor', icon: 'PaintRoller' },
  title: 'Pintar sala e dois quartos',
  description: 'Paredes com manchas de infiltração.',
  district: 'Bela Vista',
  city: 'São Paulo',
  distanceKm: 2.4,
  preferredStart: new Date(Date.now() + DAY).toISOString(),
  preferredEnd: new Date(Date.now() + 6 * DAY).toISOString(),
  budgetHintCents: null,
  proposalCount: 1,
  maxProposals: 5,
  clientFirstName: 'Marina',
  createdAt: new Date().toISOString(),
  myProposal: null,
  commissionBps: 1500,
};

function stage(over: Partial<StageDto> & Pick<StageDto, 'id' | 'seq' | 'title'>): StageDto {
  const p = calculatePrice(over.serviceCents ?? 60000);
  return {
    days: 2,
    status: 'PENDING_PAYMENT',
    serviceCents: p.serviceCents,
    totalCents: p.totalCents,
    professionalNetCents: p.professionalNetCents,
    fromChangeOrder: false,
    deliveredAt: null,
    autoReleaseAt: null,
    allowedActions: [],
    ...over,
  };
}

function md(over: Partial<MultiDayDto> = {}): MultiDayDto {
  return {
    workDays: 5,
    daysWorked: 0,
    stages: [],
    sessions: [],
    changeOrders: [],
    paidCents: 0,
    releasedCents: 0,
    refundedCents: 0,
    unpaidCents: 0,
    canCheckIn: false,
    canCheckOut: false,
    canProposeChange: false,
    ...over,
  };
}

function booking(over: Partial<BookingDto> = {}): BookingDto {
  return {
    id: 'b1',
    status: 'PENDING_PAYMENT',
    mode: 'SCHEDULED',
    urgent: null,
    recurring: null,
    canMakeRecurring: false,
    category: { slug: 'pintura', name: 'Pintor', icon: 'PaintRoller' },
    title: 'Pintar sala e dois quartos',
    scheduledStart: new Date(Date.now() + 2 * DAY).toISOString(),
    price: calculatePrice(180000),
    address: null,
    district: 'Bela Vista',
    client: { firstName: 'Marina' },
    professional: { id: 'p1', displayName: 'Paulo Pinturas', avatarUrl: null, verified: true },
    viewerRole: 'CLIENT',
    allowedActions: ['CANCEL'],
    cancellationFeeCents: null,
    cancelledBy: null,
    events: [],
    createdAt: new Date().toISOString(),
    multiDay: md(),
    pendingPayment: null,
    payments: [],
    autoReleaseAt: null,
    ...over,
  };
}

describe('multi-day services', () => {
  it('professional proposes 2 stages; the total is their sum and goes with the stages', async () => {
    const calls = setup(['CLIENT', 'PROFESSIONAL'], (method, url) => {
      if (url.endsWith('/pro/opportunities/o1/proposals') && method === 'POST')
        return json(201, { ...opportunity, myProposal: null });
      if (url.endsWith('/pro/opportunities/o1')) return json(200, opportunity);
      return null;
    });
    await renderRouter('./app', { initialUrl: '/opportunity/o1' });
    expect(await screen.findByText('Prazo')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Vários dias'));
    await fireEvent.press(screen.getByText('Dividir em etapas'));
    expect(screen.queryByLabelText('Seu preço')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Nome da etapa 1'), 'Preparação e massa');
    await fireEvent.changeText(screen.getByLabelText('Valor da etapa 1'), '60000');
    await fireEvent.changeText(screen.getByLabelText('Nome da etapa 2'), 'Pintura');
    await fireEvent.changeText(screen.getByLabelText('Valor da etapa 2'), '90000');
    await fireEvent.press(screen.getByRole('button', { name: 'Mais dias da etapa 2' }));
    expect(screen.getByText('Total: R$ 1.500 · 3 dias')).toBeOnTheScreen();
    await fireEvent.press(screen.getAllByText(/^[a-zà-ú]{3}\., \d+ de/)[0]!);
    await fireEvent.press(screen.getByText('09:00'));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar proposta de R$ 1.500' }));
    const sent = calls.find((c) => c.method === 'POST' && c.url.endsWith('/proposals'));
    expect(sent?.body).toMatchObject({
      priceCents: 150000,
      multiDay: {
        workDays: 3,
        stages: [
          { title: 'Preparação e massa', priceCents: 60000, days: 1 },
          { title: 'Pintura', priceCents: 90000, days: 2 },
        ],
      },
    });
  });

  it('client pays a stage, then confirms or contests a delivered one', async () => {
    let current = booking({
      multiDay: md({
        unpaidCents: calculatePrice(60000).totalCents + calculatePrice(90000).totalCents,
        stages: [
          stage({ id: 's1', seq: 1, title: 'Preparação e massa', allowedActions: ['PAY'] }),
          stage({
            id: 's2',
            seq: 2,
            title: 'Pintura',
            serviceCents: 90000,
            allowedActions: ['PAY'],
          }),
        ],
      }),
    });
    const calls = setup(['CLIENT'], (method, url) => {
      if (url.endsWith('/bookings/b1/stages/pay') && method === 'POST') {
        current = booking({
          status: 'IN_PROGRESS',
          multiDay: md({
            daysWorked: 2,
            stages: [
              stage({
                id: 's1',
                seq: 1,
                title: 'Preparação e massa',
                status: 'AWAITING_CONFIRMATION',
                autoReleaseAt: new Date(Date.now() + 2 * DAY).toISOString(),
                allowedActions: ['CONFIRM', 'DISPUTE'],
              }),
              stage({ id: 's2', seq: 2, title: 'Pintura', serviceCents: 90000, status: 'PAID' }),
            ],
          }),
        });
        return json(200, current);
      }
      if (url.includes('/stages/s1/dispute')) return json(200, current);
      if (url.endsWith('/bookings/b1')) return json(200, current);
      return null;
    });
    await renderRouter('./app', { initialUrl: '/booking/b1' });
    expect(await screen.findByText('Etapas')).toBeOnTheScreen();
    expect(screen.getByText('5 dias de trabalho')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Pagar todas as etapas/ })).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Pagar etapa 1: Preparação e massa' }),
    );
    expect(calls.find((c) => c.url.endsWith('/stages/pay'))?.body).toEqual({
      method: 'PIX',
      stageId: 's1',
    });
    expect(await screen.findByText('Dia 2 de 5')).toBeOnTheScreen();
    expect(screen.getByText(/Sem resposta, o pagamento é liberado em/)).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Contestar etapa 1: Preparação e massa' }),
    );
    const send = screen.getByRole('button', { name: 'Enviar contestação' });
    expect(send).toBeDisabled();
    await fireEvent.changeText(
      screen.getByLabelText('O que não ficou como combinado?'),
      'A parede do fundo ficou manchada.',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar contestação' }));
    expect(calls.find((c) => c.url.endsWith('/stages/s1/dispute'))?.body).toEqual({
      reason: 'A parede do fundo ficou manchada.',
    });
  });

  it('client approves a change order and sees the proportional cancellation preview', async () => {
    const running = stage({
      id: 's2',
      seq: 2,
      title: 'Pintura',
      serviceCents: 90000,
      status: 'IN_PROGRESS',
    });
    const current = booking({
      status: 'IN_PROGRESS',
      multiDay: md({
        stages: [
          stage({ id: 's1', seq: 1, title: 'Preparação e massa', status: 'COMPLETED' }),
          running,
        ],
        changeOrders: [
          {
            id: 'co1',
            status: 'PROPOSED',
            description: 'Massa extra na parede com infiltração',
            deltaCents: 20000,
            extraDays: 1,
            targetStageTitle: null,
            createdAt: new Date().toISOString(),
            answeredAt: null,
          },
        ],
      }),
    });
    const calls = setup(['CLIENT'], (_m, url) => {
      if (url.endsWith('/change-orders/co1/answer')) return json(200, current);
      if (url.endsWith('/bookings/b1')) return json(200, current);
      return null;
    });
    await renderRouter('./app', { initialUrl: '/booking/b1' });
    expect(await screen.findByText('Aditivo para aprovar')).toBeOnTheScreen();
    expect(screen.getByText('+ R$ 200 · + 1 dia')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Aprovar' }));
    expect(calls.find((c) => c.url.endsWith('/answer'))?.body).toEqual({ approve: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Encerrar o serviço' }));
    const fee = Math.max(1500, Math.round(90000 * 0.2));
    expect(
      screen.getByText(
        `Etapas concluídas ou entregues ficam pagas ao profissional. Você recebe ${formatBRL(running.totalCents - fee)} de volta; taxa de ${formatBRL(fee)} sobre a etapa em andamento.`,
      ),
    ).toBeOnTheScreen();
  });

  it('professional checks in, finishes a stage and proposes a cheaper stage', async () => {
    const pro = (over: Partial<MultiDayDto> = {}) =>
      booking({
        viewerRole: 'PROFESSIONAL',
        status: 'IN_PROGRESS',
        multiDay: md({
          canCheckIn: true,
          canProposeChange: true,
          stages: [
            stage({
              id: 's1',
              seq: 1,
              title: 'Preparação e massa',
              status: 'IN_PROGRESS',
              allowedActions: ['DELIVER'],
            }),
            stage({ id: 's2', seq: 2, title: 'Pintura', serviceCents: 90000, status: 'PAID' }),
          ],
          ...over,
        }),
      });
    let current = pro();
    const calls = setup(['CLIENT', 'PROFESSIONAL'], (method, url) => {
      if (url.endsWith('/check-in') && method === 'POST') {
        current = pro({ canCheckIn: false, canCheckOut: true, daysWorked: 1 });
        return json(200, current);
      }
      if (method === 'POST') return json(200, current);
      if (url.endsWith('/bookings/b1')) return json(200, current);
      return null;
    });
    await renderRouter('./app', { initialUrl: '/booking/b1' });
    expect(await screen.findByText('Diário de obra')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Registrar chegada' }));
    expect(await screen.findByRole('button', { name: 'Registrar saída' })).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Concluir etapa 1: Preparação e massa' }),
    );
    expect(calls.some((c) => c.url.endsWith('/stages/s1/deliver'))).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: 'Propor aditivo' }));
    await fireEvent.press(screen.getByText('Diminui o valor'));
    await fireEvent.changeText(screen.getByLabelText('O que muda'), 'Sem a mureta do fundo');
    await fireEvent.changeText(screen.getByLabelText('Valor a menos'), '10000');
    await fireEvent.press(screen.getAllByText('2. Pintura').at(-1)!);
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar ao cliente' }));
    expect(calls.find((c) => c.url.endsWith('/change-orders'))?.body).toEqual({
      description: 'Sem a mureta do fundo',
      deltaCents: -10000,
      extraDays: 0,
      targetStageId: 's2',
    });
  });
});
