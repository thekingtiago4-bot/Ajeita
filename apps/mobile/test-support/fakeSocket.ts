/** Fake socket.io client for tests: records handlers so a test can emit server hints. */
type MockHandler = (payload?: unknown) => void;
interface MockSocket {
  connected: boolean;
  on: (event: string, fn: MockHandler) => MockSocket;
  connect: () => void;
  disconnect: () => void;
  removeAllListeners: () => void;
  __emit: (event: string, payload?: unknown) => void;
}
const handlers = new Map<string, MockHandler[]>();
const socket: MockSocket = {
  connected: false,
  on: jest.fn((event: string, fn: MockHandler) => {
    handlers.set(event, [...(handlers.get(event) ?? []), fn]);
    return socket;
  }),
  connect: jest.fn(),
  disconnect: jest.fn(),
  removeAllListeners: jest.fn(() => handlers.clear()),
  __emit: (event: string, payload?: unknown) => {
    for (const fn of handlers.get(event) ?? []) fn(payload);
  },
};

export const io = jest.fn(() => socket);
export const __socket = socket;
