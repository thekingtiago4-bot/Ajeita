import { type ConversationDto, type MessageDto, type NotificationListDto } from '@ajeita/shared';
import { act, fireEvent, screen } from '@testing-library/react-native';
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

const conv: ConversationDto = {
  id: 'c1',
  viewerRole: 'CLIENT',
  counterpart: { name: 'Ana Jardins', avatarUrl: null, verified: true },
  subject: { title: 'Corte de grama', categoryIcon: 'Plant', requestId: 'r1', bookingId: null },
  contactsUnlocked: false,
  lastMessage: null,
  unreadCount: 1,
  updatedAt: new Date().toISOString(),
};
const msg = (id: string, over: Partial<MessageDto>): MessageDto => ({
  id,
  conversationId: 'c1',
  senderRole: 'PROFESSIONAL',
  mine: false,
  kind: 'TEXT',
  body: '',
  masked: false,
  createdAt: new Date().toISOString(),
  readAt: null,
  ...over,
});

function setup() {
  const mem = jest.requireMock<{ __mem: Map<string, string> }>('expo-secure-store').__mem;
  mem.clear();
  mem.set('ajeita.session.v1', JSON.stringify({ accessToken: 'A', refreshToken: 'R'.repeat(43) }));
  const messages: MessageDto[] = [
    msg('m0', { kind: 'SYSTEM', senderRole: null, body: 'Proposta enviada: R$ 150,00' }),
    msg('m1', { body: 'Posso ir amanhã cedo.' }),
  ];
  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  globalThis.fetch = jest.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({
      method,
      url,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    if (url.endsWith('/me'))
      return json(200, {
        id: 'u1',
        phone: '+5511987654321',
        name: 'Carla Souza',
        email: null,
        roles: ['CLIENT'],
        createdAt: '',
      });
    if (url.endsWith('/conversations/c1/messages') && method === 'POST') {
      const m = msg(`m${messages.length}`, {
        mine: true,
        senderRole: 'CLIENT',
        body: 'Me liga no •••',
        masked: true,
      });
      messages.push(m);
      return json(201, m);
    }
    if (url.includes('/conversations/c1/messages'))
      return json(200, { items: [...messages], nextCursor: null });
    if (url.endsWith('/conversations/c1/read')) return json(204, null);
    if (url.endsWith('/conversations/c1')) return json(200, conv);
    if (url.endsWith('/conversations')) return json(200, [conv]);
    if (url.endsWith('/notifications'))
      return json(200, { items: [], unreadCount: 0 } satisfies NotificationListDto);
    return json(200, []);
  }) as unknown as typeof fetch;
  return { calls, messages };
}

describe('conversation screen', () => {
  it('shows the thread, marks it read, sends masked text and refreshes on a realtime hint', async () => {
    const { calls, messages } = setup();
    await renderRouter('./app', { initialUrl: '/conversation/c1' });
    expect(await screen.findByText('Posso ir amanhã cedo.')).toBeOnTheScreen();
    expect(screen.getByText('Proposta enviada: R$ 150,00')).toBeOnTheScreen();
    expect(screen.getByText(/Telefones e links ficam ocultos até o pagamento/)).toBeOnTheScreen();
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/conversations/c1/read'))).toBe(
      true,
    );

    await fireEvent.changeText(screen.getByLabelText('Mensagem'), 'Me liga no 11 98765-4321');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText('Me liga no •••')).toBeOnTheScreen();
    expect(
      calls.find((c) => c.method === 'POST' && c.url.endsWith('/conversations/c1/messages'))?.body,
    ).toEqual({ body: 'Me liga no 11 98765-4321' });

    // The other side answers: the server only sends a hint; the screen re-reads via REST.
    messages.push(msg('m9', { body: 'Combinado!' }));
    const { __socket } = jest.requireMock<{
      __socket: { __emit: (e: string, p: unknown) => void };
    }>('socket.io-client');
    await act(() => __socket.__emit('message', { conversationId: 'c1' }));
    expect(await screen.findByText('Combinado!')).toBeOnTheScreen();
  });
});
