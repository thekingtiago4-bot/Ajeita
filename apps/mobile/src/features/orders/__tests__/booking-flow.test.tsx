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
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));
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
    pendingPayment: null,
    payments: [],
    autoReleaseAt: null,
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

const PIX = {
  id: 'pix1',
  method: 'PIX' as const,
  status: 'PENDING' as const,
  amountCents: 15750,
  refundedCents: 0,
  pix: {
    copyPaste: '00020126580014br.gov.bcb.pix0136fake-code',
    expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
  },
  card: null,
  sandbox: true,
  createdAt: new Date().toISOString(),
};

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
    const paid = () => ({
      ...current,
      status: 'CONFIRMED' as const,
      allowedActions: ['CANCEL' as const],
      pendingPayment: null,
      events: [...current.events, { toStatus: 'CONFIRMED' as const, at: new Date().toISOString() }],
    });
    if (url.endsWith('/sandbox/payments/pix1/pay-pix')) {
      current = { ...paid(), payments: [{ ...PIX, status: 'CAPTURED', pix: null }] };
      return json(200, { ok: true });
    }
    if (
      url.endsWith('/bookings/b1/pay') &&
      typeof init?.body === 'string' &&
      init.body.includes('PIX')
    ) {
      current = { ...current, pendingPayment: PIX };
      return json(200, current);
    }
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
    const pay = () => screen.getByRole('button', { name: 'Pagar R$ 157,50' });
    expect(pay()).toBeDisabled(); // card form still empty
    await fireEvent.changeText(screen.getByLabelText('Número do cartão'), '4111111111111111');
    await fireEvent.changeText(screen.getByLabelText('Validade'), '1230');
    await fireEvent.changeText(screen.getByLabelText('Código de segurança'), '123');
    await fireEvent.press(pay());
    // Not a sandbox test card: refused on the device, nothing sent.
    expect(screen.getByText(/cartão de teste/i)).toBeOnTheScreen();
    expect(posts.some((p) => p.url.endsWith('/pay'))).toBe(false);
    await fireEvent.changeText(screen.getByLabelText('Número do cartão'), '4242424242424242');
    expect(screen.getByDisplayValue('4242 4242 4242 4242')).toBeOnTheScreen();
    await fireEvent.press(pay());
    expect(await screen.findByText('Confirmado')).toBeOnTheScreen();
    // Only the token travels: never the number, expiry or CVV.
    expect(posts.find((p) => p.url.endsWith('/pay'))?.body).toEqual({
      method: 'CARD',
      cardToken: 'tok_test_visa_4242_approved',
    });
    expect(JSON.stringify(posts)).not.toMatch(/4242424242424242|"123"/);

    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar agendamento' }));
    expect(screen.getByText(/Sem custo: você recebe o valor integral de volta/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByText('Cancelado')).toBeOnTheScreen();
  });

  it('client pays with Pix: copy-and-paste code, then the sandbox payment confirms it', async () => {
    const posts = setup(booking({}));
    await renderRouter('./app', { initialUrl: '/booking/b1' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Gerar Pix de R$ 157,50' }));
    expect(await screen.findByText('Pague R$ 157,50 com Pix')).toBeOnTheScreen();
    expect(screen.getByText('00020126580014br.gov.bcb.pix0136fake-code')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Copiar código Pix' }));
    expect(
      jest.requireMock<{ setStringAsync: jest.Mock }>('expo-clipboard').setStringAsync,
    ).toHaveBeenCalledWith('00020126580014br.gov.bcb.pix0136fake-code');
    expect(await screen.findByRole('button', { name: 'Código copiado' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Gerar Pix/ })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Simular pagamento do Pix' }));
    expect(await screen.findByText('Confirmado')).toBeOnTheScreen();
    expect(posts.map((p) => p.url.replace(/^.*\/v1/, ''))).toEqual([
      '/bookings/b1/pay',
      '/sandbox/payments/pix1/pay-pix',
    ]);
    expect(screen.getByText('Pix · R$ 157,50')).toBeOnTheScreen();
    expect(screen.getByText('Pago · retido até a conclusão')).toBeOnTheScreen();
  });

  it('a declined card shows why; switching to Pix clears the message', async () => {
    setup(booking({}));
    globalThis.fetch = ((orig) =>
      jest.fn((url: string, init?: RequestInit) =>
        url.endsWith('/bookings/b1/pay')
          ? json(402, {
              error: {
                code: 'CARD_DECLINED',
                message: 'O banco recusou o cartão. Tente outro cartão ou pague com Pix.',
              },
            })
          : orig(url, init),
      ))(globalThis.fetch) as unknown as typeof fetch;
    await renderRouter('./app', { initialUrl: '/booking/b1' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Cartão de crédito' }));
    await fireEvent.changeText(screen.getByLabelText('Número do cartão'), '4000000000000002');
    await fireEvent.changeText(screen.getByLabelText('Validade'), '1230');
    await fireEvent.changeText(screen.getByLabelText('Código de segurança'), '123');
    await fireEvent.press(screen.getByRole('button', { name: 'Pagar R$ 157,50' }));
    expect(await screen.findByText(/O banco recusou o cartão/)).toBeOnTheScreen();
    expect(screen.getByText('Aguardando pagamento')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Pix' }));
    expect(screen.queryByText(/O banco recusou o cartão/)).toBeNull();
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
