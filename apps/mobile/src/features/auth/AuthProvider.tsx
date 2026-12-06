import { type AuthTokens, type MeDto } from '@ajeita/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { ApiClient, ApiError } from '@/lib/api-client';
import { createDemoApi } from '@/demo/mockApi';
import { API_URL, IS_DEMO } from '@/lib/config';
import { createTokenStore } from '@/lib/token-store';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthContextValue {
  status: Status;
  me: MeDto | null;
  api: ApiClient;
  signIn: (tokens: AuthTokens) => Promise<void>;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createTokenStore);
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<MeDto | null>(null);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            retry: (count, err) =>
              !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
          },
        },
      }),
  );

  const resetToSignedOut = useCallback(() => {
    setMe(null);
    setStatus('signedOut');
    queryClient.clear();
  }, [queryClient]);

  const [api] = useState(
    () =>
      new ApiClient({
        baseUrl: IS_DEMO ? 'https://demo.ajeita.local' : API_URL,
        store,
        onSessionExpired: () => resetToSignedOut(),
        // Public demo: in-browser fake API (DEC-030). Inert in regular builds.
        ...(IS_DEMO ? { fetchImpl: createDemoApi() as unknown as typeof fetch } : {}),
      }),
  );

  const loadMe = useCallback(async () => {
    const profile = await api.get<MeDto>('/me');
    setMe(profile);
    setStatus('signedIn');
  }, [api]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const tokens = await store.get();
      if (!tokens) return !cancelled && setStatus('signedOut');
      try {
        await loadMe();
      } catch (e) {
        // Offline at startup: keep the session; screens show their own error states.
        if (e instanceof ApiError && e.code === 'NETWORK')
          return !cancelled && setStatus('signedIn');
        await store.clear();
        if (!cancelled) setStatus('signedOut');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [store, loadMe]);

  const signIn = useCallback(
    async (tokens: AuthTokens) => {
      await store.set({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
      await loadMe();
    },
    [store, loadMe],
  );

  const signOut = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* best effort: local sign-out must always succeed */
    }
    await store.clear();
    resetToSignedOut();
  }, [api, store, resetToSignedOut]);

  const value = useMemo<AuthContextValue>(
    () => ({ status, me, api, signIn, signOut, refreshMe: loadMe }),
    [status, me, api, signIn, signOut, loadMe],
  );

  return (
    <AuthContext.Provider value={value}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function useApi(): ApiClient {
  return useAuth().api;
}
