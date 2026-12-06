import type * as FakeSocket from './test-support/fakeSocket';

// The realtime channel never opens a real socket in tests (see test-support/fakeSocket.ts).
jest.mock('socket.io-client', () =>
  jest.requireActual<typeof FakeSocket>('./test-support/fakeSocket'),
);
