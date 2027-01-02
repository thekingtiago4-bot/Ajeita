import {
  type EarningsDto,
  type PayoutAccountDto,
  type PayoutAccountInput,
  type PayoutDto,
  REAUTH_HEADER,
  type ReauthTokenDto,
  type SavedCardDto,
} from '@ajeita/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { ApiError } from '@/lib/api-client';
import { useApi } from '@/features/auth/AuthProvider';

const keys = { cards: ['me', 'cards'] as const, earnings: ['pro', 'earnings'] as const };

export function useSavedCards(enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: keys.cards,
    queryFn: () => api.get<SavedCardDto[]>('/me/cards'),
    enabled,
  });
}

export function useRemoveCard() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/me/cards/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.cards }),
  });
}

export function useEarnings() {
  const api = useApi();
  return useQuery({
    queryKey: keys.earnings,
    queryFn: () => api.get<EarningsDto>('/pro/earnings'),
    staleTime: 0,
  });
}

/** Proof of a fresh SMS code, kept in memory only (never persisted) until it expires. */
let cached: { token: string; until: number } | null = null;
export const clearReauthCache = () => {
  cached = null;
};

/**
 * Step-up check for sensitive money actions (SECURITY.md, DEC-039). `run(action)` calls the action
 * with a valid proof; without one it sends an SMS code and waits for `verify(code)`.
 */
export function useReauth() {
  const api = useApi();
  const [pending, setPending] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const action = useRef<((token: string) => Promise<unknown>) | null>(null);

  const sendCode = useCallback(async () => {
    setSending(true);
    setError(null);
    try {
      await api.post('/auth/reauth/request');
    } catch (e) {
      // Cooldown: a code was already sent; the client can still type it.
      if (!(e instanceof ApiError && e.code === 'AUTH_OTP_COOLDOWN'))
        setError(e instanceof ApiError ? e.message : 'Não foi possível enviar o código.');
    } finally {
      setSending(false);
    }
  }, [api]);

  const run = useCallback(
    async (fn: (token: string) => Promise<unknown>) => {
      if (cached && cached.until > Date.now()) {
        try {
          return await fn(cached.token);
        } catch (e) {
          if (!(e instanceof ApiError && e.code === 'AUTH_REAUTH_REQUIRED')) throw e;
          cached = null;
        }
      }
      action.current = fn;
      setPending(true);
      await sendCode();
      return undefined;
    },
    [sendCode],
  );

  const verify = useCallback(
    async (code: string) => {
      setError(null);
      try {
        const r = await api.post<ReauthTokenDto>('/auth/reauth/verify', { code });
        cached = { token: r.reauthToken, until: Date.now() + (r.expiresInSec - 15) * 1000 };
        setPending(false);
        const fn = action.current;
        action.current = null;
        if (fn) await fn(r.reauthToken);
        return true;
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Não foi possível confirmar o código.');
        return false;
      }
    },
    [api],
  );

  return {
    pending,
    sending,
    error,
    run,
    verify,
    resend: sendCode,
    cancel: () => {
      action.current = null;
      setPending(false);
      setError(null);
    },
  };
}
export type ReauthState = ReturnType<typeof useReauth>;

export function useWalletActions() {
  const api = useApi();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: keys.earnings });
  const h = (token: string) => ({ [REAUTH_HEADER]: token });
  return {
    setAccount: async (token: string, input: PayoutAccountInput) => {
      const r = await api.put<PayoutAccountDto>('/pro/payout-account', input, h(token));
      await refresh();
      return r;
    },
    payout: async (token: string, amountCents?: number) => {
      const r = await api.post<PayoutDto>(
        '/pro/payouts',
        amountCents ? { amountCents } : {},
        h(token),
      );
      await refresh();
      return r;
    },
    refresh,
  };
}
