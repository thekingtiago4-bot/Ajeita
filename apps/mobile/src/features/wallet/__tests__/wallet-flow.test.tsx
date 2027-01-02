import { fireEvent, screen, waitFor } from '@testing-library/react-native';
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

interface Call {
  url: string;
  method: string;
  body: unknown;
  headers: Record<string, string>;
}

function setup() {
  const mem = jest.requireMock<{ __mem: Map<string, string> }>('expo-secure-store').__mem;
  mem.clear();
  mem.set('ajeita.session.v1', JSON.stringify({ accessToken: 'A', refreshToken: 'R'.repeat(43) }));
  const calls: Call[] = [];
  let account: object | null = null;
  let available = 28900;
  let cards = [
    { id: 'c1', brand: 'visa', last4: '4242', expMonth: 12, expYear: 2031, createdAt: '' },
  ];
  globalThis.fetch = jest.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body, headers });
    const reauthed = headers['x-reauth-token'] === 'RT';
    if (url.endsWith('/me'))
      return json(200, {
        id: 'u1',
        phone: '+5511987654321',
        name: 'Josué Andrade',
        email: null,
        roles: ['CLIENT', 'PROFESSIONAL'],
        createdAt: '',
      });
    if (url.endsWith('/pro/profile') && method === 'GET')
      return json(200, {
        id: 'p1',
        status: 'APPROVED',
        displayName: 'Josué',
        bio: null,
        cpfLast4: null,
        birthDate: null,
        categories: [],
        baseLocation: null,
        serviceRadiusKm: 10,
        documents: { DOCUMENT: true, SELFIE: true, BACKGROUND_CHECK: false },
        rejectionReason: null,
        verifiedAt: null,
        checklist: (['identity', 'services', 'area', 'documents'] as const).map((key) => ({
          key,
          done: true,
          missing: [],
        })),
      });
    if (url.endsWith('/pro/presence')) return json(200, { online: false, urgentCategories: [] });
    if (url.endsWith('/pro/earnings'))
      return json(200, {
        availableCents: available,
        pendingCents: 10200,
        inEscrowCents: 0,
        paidOutCents: 0,
        nextReleaseAt: '2027-01-05T12:00:00Z',
        minPayoutCents: 2000,
        payoutAccount: account,
        entries: [
          {
            id: 'l1',
            kind: 'RELEASE',
            amountCents: 15300,
            title: 'Jardinagem',
            bookingId: 'b1',
            at: '2026-12-28T12:00:00Z',
            availableAt: '2026-12-30T12:00:00Z',
          },
        ],
        payouts: [],
        sandbox: true,
      });
    if (url.endsWith('/auth/reauth/request')) return json(202, { expiresInSec: 300 });
    if (url.endsWith('/auth/reauth/verify'))
      return (body as { code: string }).code === '123456'
        ? json(200, { reauthToken: 'RT', expiresInSec: 300 })
        : json(422, { error: { code: 'AUTH_INVALID_OTP', message: 'Código incorreto.' } });
    if (url.endsWith('/pro/payout-account') && method === 'PUT') {
      if (!reauthed)
        return json(403, { error: { code: 'AUTH_REAUTH_REQUIRED', message: 'Confirme.' } });
      account = {
        pixKeyType: 'EMAIL',
        pixKeyMasked: 'jo***@exemplo.com',
        holderName: 'Josué Andrade',
        updatedAt: '',
      };
      return json(200, account);
    }
    if (url.endsWith('/pro/payouts') && method === 'POST') {
      if (!reauthed)
        return json(403, { error: { code: 'AUTH_REAUTH_REQUIRED', message: 'Confirme.' } });
      available = 0;
      return json(201, { id: 'po1', amountCents: 28900, status: 'PAID' });
    }
    if (url.endsWith('/me/cards') && method === 'GET') return json(200, cards);
    if (url.includes('/me/cards/') && method === 'DELETE') {
      cards = [];
      return Promise.resolve({
        ok: true,
        status: 204,
        json: () => Promise.resolve({}),
      } as Response);
    }
    return json(200, []);
  }) as unknown as typeof fetch;
  return calls;
}

describe('wallet (DEC-039)', () => {
  it('client sees and removes saved cards', async () => {
    const calls = setup();
    await renderRouter('./app', { initialUrl: '/account/cards' });
    expect(await screen.findByText('Visa •••• 4242')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Remover' }));
    expect(await screen.findByText('Nenhum cartão salvo')).toBeOnTheScreen();
    expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/me/cards/c1'))).toBe(true);
  });

  it('professional saves a Pix key and withdraws, each after an SMS code', async () => {
    const calls = setup();
    await renderRouter('./app', { initialUrl: '/account' });
    await fireEvent.press(await screen.findByRole('button', { name: /Modo profissional/ }));
    await fireEvent.press(await screen.findByLabelText('Ganhos'));
    expect(await screen.findByText(/^R\$\s289$/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Sacar' })).toBeDisabled();

    await fireEvent.press(screen.getByRole('button', { name: 'E-mail' }));
    await fireEvent.changeText(screen.getByLabelText('E-mail'), 'josue@exemplo.com');
    await fireEvent.changeText(screen.getByLabelText('Nome do titular'), 'Josué Andrade');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar chave' }));

    // Step-up: code sent, wrong code refused, right code → the save goes through.
    expect(await screen.findByText('Confirme que é você')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId('otp-input'), '000000');
    expect(await screen.findByText('Código incorreto.')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId('otp-input'), '123456');
    expect(await screen.findByText('Chave Pix salva.')).toBeOnTheScreen();
    expect(await screen.findByText(/jo\*\*\*@exemplo\.com/)).toBeOnTheScreen();
    const put = calls.filter((c) => c.url.endsWith('/pro/payout-account'));
    expect(put.at(-1)?.body).toEqual({
      pixKeyType: 'EMAIL',
      pixKey: 'josue@exemplo.com',
      holderName: 'Josué Andrade',
    });
    expect(put.at(-1)?.headers['x-reauth-token']).toBe('RT');

    // The proof is reused for the payout (still valid): no second code.
    await fireEvent.press(await screen.findByRole('button', { name: /^Sacar R\$\s289$/ }));
    expect(await screen.findByText('Saque enviado para a sua chave Pix.')).toBeOnTheScreen();
    expect(calls.filter((c) => c.url.endsWith('/auth/reauth/request'))).toHaveLength(1);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sacar' })).toBeDisabled());
  });
});
