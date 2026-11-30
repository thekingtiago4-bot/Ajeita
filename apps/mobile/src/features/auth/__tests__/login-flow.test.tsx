import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

jest.mock('expo-secure-store', () => {
  const mem = new Map<string, string>();
  return {
    __reset: () => mem.clear(),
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

const me = {
  id: 'u1',
  phone: '+5511987654321',
  name: 'Carla Souza',
  email: null,
  roles: ['CLIENT'],
  createdAt: '2026-11-30T00:00:00Z',
};

describe('login flow (router + API contract)', () => {
  let calls: Array<{ url: string; body: unknown }>;

  beforeEach(() => {
    jest.requireMock<{ __reset: () => void }>('expo-secure-store').__reset();
    calls = [];
    globalThis.fetch = jest.fn((url: string, init?: RequestInit) => {
      const body =
        typeof init?.body === 'string'
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : undefined;
      calls.push({ url, body });
      if (url.endsWith('/auth/otp/request'))
        return json(202, { expiresInSec: 300, resendInSec: 60 });
      if (url.endsWith('/auth/otp/verify')) {
        if (!body?.name)
          return json(422, {
            error: { code: 'AUTH_PROFILE_REQUIRED', message: 'Informe seu nome' },
          });
        return json(200, {
          accessToken: 'A',
          refreshToken: 'R'.repeat(43),
          accessTokenExpiresIn: 900,
          isNewUser: true,
        });
      }
      if (url.endsWith('/me')) return json(200, me);
      if (url.endsWith('/me/addresses')) return json(200, []);
      if (url.endsWith('/catalog/categories')) return json(200, []);
      return json(404, { error: { code: 'NOT_FOUND', message: '' } });
    }) as unknown as typeof fetch;
  });

  it('signs up: welcome → phone → code → profile → home', async () => {
    await renderRouter('./app', { initialUrl: '/' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Entrar com celular' }));
    await fireEvent.changeText(await screen.findByLabelText('Celular com DDD'), '11987654321');
    expect(screen.getByDisplayValue('(11) 98765-4321')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar código' }));

    await fireEvent.changeText(await screen.findByTestId('otp-input'), '123456');
    await fireEvent.changeText(await screen.findByLabelText('Nome'), 'Carla Souza');
    await fireEvent.press(screen.getByRole('checkbox'));
    await fireEvent.press(screen.getByRole('button', { name: 'Criar conta' }));

    expect(await screen.findByText(/Carla\.\s*O que vamos ajeitar hoje\?/)).toBeOnTheScreen();
    // Without an address, both the header and the nearby section invite the user to add one.
    expect(screen.getAllByText('Adicionar endereço')).toHaveLength(2);
    expect(screen.getByText(/Adicione um endereço para ver profissionais/)).toBeOnTheScreen();

    const otp = calls.find((c) => c.url.endsWith('/auth/otp/request'));
    expect(otp?.body).toEqual({ phone: '+5511987654321' });
    const finalVerify = calls.filter((c) => c.url.endsWith('/auth/otp/verify')).at(-1);
    expect(finalVerify?.body).toEqual({
      phone: '+5511987654321',
      code: '123456',
      name: 'Carla Souza',
      acceptTerms: true,
    });
  });

  it('keeps the create-account button disabled until terms are accepted', async () => {
    await renderRouter('./app', { initialUrl: '/profile?phone=%2B5511987654321&code=123456' });
    await fireEvent.changeText(await screen.findByLabelText('Nome'), 'Carla');
    expect(screen.getByRole('button', { name: 'Criar conta' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('checkbox'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Criar conta' })).toBeEnabled());
  });
});
