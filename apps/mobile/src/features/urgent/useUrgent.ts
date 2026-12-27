import {
  type BookingDto,
  type CreateUrgentInput,
  type FinalPriceInput,
  TRACKING_INTERVAL_MS,
  type TrackingDto,
  type DispatchOfferDto,
  type PresenceDto,
  type PresenceInput,
  type UrgentCallDto,
  type UrgentQuoteDto,
  type UrgentQuoteInput,
} from '@ajeita/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useApi } from '@/features/auth/AuthProvider';
import { useRealtimeConnected } from '@/features/realtime/RealtimeProvider';
import { currentPosition } from './useCurrentPlace';

export const urgentKeys = {
  quote: (i: UrgentQuoteInput) => ['urgent-quote', i] as const,
  call: (id: string) => ['urgent', id] as const,
  presence: ['presence'] as const,
  offers: ['dispatch-offers'] as const,
};

export function useUrgentQuote(input: UrgentQuoteInput | null) {
  const api = useApi();
  return useQuery({
    queryKey: urgentKeys.quote(input ?? { categorySlug: '', pickup: { lat: 0, lng: 0 } }),
    queryFn: () => api.post<UrgentQuoteDto>('/urgent/quote', input),
    enabled: input !== null,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function useCreateUrgent() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateUrgentInput) => api.post<UrgentCallDto>('/urgent', input),
    onSuccess: (u) => qc.setQueryData(urgentKeys.call(u.id), u),
  });
}

/**
 * The call screen polls while searching even with realtime up: each read also advances the
 * dispatch waves server-side, and the radius/progress shown must move every few seconds.
 */
export function useUrgentCall(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: urgentKeys.call(id),
    queryFn: () => api.get<UrgentCallDto>(`/urgent/${id}`),
    staleTime: 0,
    refetchInterval: (q) => (q.state.data?.status === 'SEARCHING' ? 3000 : false),
  });
}

export function useCancelUrgent(id: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<UrgentCallDto>(`/urgent/${id}/cancel`),
    onSuccess: (u) => qc.setQueryData(urgentKeys.call(id), u),
  });
}

// ───── Professional ─────

export function usePresence(enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: urgentKeys.presence,
    queryFn: () => api.get<PresenceDto>('/pro/presence'),
    enabled,
  });
}

export function useSetPresence() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PresenceInput) => api.put<PresenceDto>('/pro/presence', input),
    onSuccess: (p) => {
      qc.setQueryData(urgentKeys.presence, p);
      void qc.invalidateQueries({ queryKey: urgentKeys.offers });
    },
  });
}

export function useDispatchOffers(online: boolean) {
  const api = useApi();
  const realtime = useRealtimeConnected();
  return useQuery({
    queryKey: urgentKeys.offers,
    queryFn: () => api.get<DispatchOfferDto[]>('/pro/dispatch/offers'),
    enabled: online,
    staleTime: 0,
    // Offers live 30 s: poll when the live channel is down so none is missed.
    refetchInterval: online && !realtime ? 4000 : false,
  });
}

export function useRespondOffer() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) =>
      accept
        ? api.post<{ bookingId: string }>(`/pro/dispatch/offers/${id}/accept`)
        : api.post<undefined>(`/pro/dispatch/offers/${id}/decline`).then(() => null),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: urgentKeys.offers });
      void qc.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

// ───── After the accept: live position and final price (DEC-035) ─────

export function useTracking(bookingId: string, enabled: boolean) {
  const api = useApi();
  const realtime = useRealtimeConnected();
  return useQuery({
    queryKey: ['tracking', bookingId] as const,
    queryFn: () => api.get<TrackingDto>(`/bookings/${bookingId}/tracking`),
    enabled,
    staleTime: 0,
    // Positions arrive as realtime hints; poll only when the live channel is down.
    refetchInterval: enabled && !realtime ? TRACKING_INTERVAL_MS : false,
  });
}

/** Sends the professional's position every 10 s while `active` (heading to the job). */
export function useShareLocation(bookingId: string, active: boolean) {
  const api = useApi();
  const [state, setState] = useState<'idle' | 'sharing' | 'denied'>('idle');
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    const send = async () => {
      const point = await currentPosition().catch(() => null);
      if (stopped) return;
      if (!point) return setState('denied');
      await api.put(`/bookings/${bookingId}/location`, point).catch(() => undefined);
      if (!stopped) setState('sharing');
    };
    void send();
    const timer = setInterval(() => void send(), TRACKING_INTERVAL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [api, bookingId, active]);
  return active ? state : 'idle';
}

export function useFinalPrice(bookingId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FinalPriceInput) =>
      api.post<BookingDto>(`/bookings/${bookingId}/final-price`, input),
    onSuccess: (b) => qc.setQueryData(['booking', bookingId], b),
  });
}

export function useAnswerPrice(bookingId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (approve: boolean) =>
      api.post<BookingDto>(`/bookings/${bookingId}/final-price/answer`, { approve }),
    onSuccess: (b) => qc.setQueryData(['booking', bookingId], b),
    onError: () => void qc.invalidateQueries({ queryKey: ['booking', bookingId] }),
  });
}
