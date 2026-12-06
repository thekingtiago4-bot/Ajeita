import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from '@/features/auth/AuthProvider';
import { API_URL, IS_DEMO } from '@/lib/config';
import { REALTIME_EVENTS, staleKeysFor } from './events';

const RealtimeContext = createContext<{ connected: boolean }>({ connected: false });

/** True while the live channel is up — screens can relax their polling fallbacks. */
export function useRealtimeConnected(): boolean {
  return useContext(RealtimeContext).connected;
}

/**
 * Keeps one socket.io connection to `/rt` while signed in and turns server hints into
 * query invalidations. The demo build has no server: it re-reads the inbox periodically instead.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { status, api } = useAuth();
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  const signedIn = status === 'signedIn';

  useEffect(() => {
    if (!signedIn) return;
    if (IS_DEMO) {
      const timer = setInterval(() => {
        void qc.invalidateQueries({ queryKey: ['conversations'] });
        void qc.invalidateQueries({ queryKey: ['notifications'] });
        void qc.invalidateQueries({ queryKey: ['messages'] });
      }, 3000);
      return () => clearInterval(timer);
    }

    const socket: Socket = io(`${API_URL}/rt`, {
      transports: ['websocket'],
      // Read the token on every (re)connect so a refreshed token is picked up.
      auth: (cb) => void api.accessToken().then((token) => cb({ token })),
      reconnectionDelayMax: 10_000,
    });
    const onEvent = (event: (typeof REALTIME_EVENTS)[number]) => (payload: unknown) => {
      for (const queryKey of staleKeysFor(event, payload)) void qc.invalidateQueries({ queryKey });
    };
    for (const e of REALTIME_EVENTS) socket.on(e, onEvent(e));
    socket.on('connect', () => {
      setConnected(true);
      // Anything may have changed while offline.
      void qc.invalidateQueries({ queryKey: ['conversations'] });
      void qc.invalidateQueries({ queryKey: ['notifications'] });
    });
    socket.on('disconnect', (reason) => {
      setConnected(false);
      // Server refused us (expired access token): a REST call refreshes it, then retry.
      if (reason === 'io server disconnect')
        void api
          .get('/me')
          .catch(() => undefined)
          .then(() => socket.connect());
    });
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && !socket.connected) socket.connect();
    });
    return () => {
      sub.remove();
      socket.removeAllListeners();
      socket.disconnect();
      setConnected(false);
    };
  }, [signedIn, api, qc]);

  return <RealtimeContext.Provider value={{ connected }}>{children}</RealtimeContext.Provider>;
}
