import {
  type CreateUrgentInput,
  type DispatchOfferDto,
  type PresenceDto,
  type PresenceInput,
  type UrgentCallDto,
  type UrgentQuoteDto,
  type UrgentQuoteInput,
} from '@ajeita/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/features/auth/AuthProvider';
import { useRealtimeConnected } from '@/features/realtime/RealtimeProvider';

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
