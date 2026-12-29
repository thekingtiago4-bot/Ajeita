import {
  type BookingDto,
  type CreatePackageBookingInput,
  type CreateProposalInput,
  type CreateServiceRequestInput,
  type OpportunityDto,
  type ServiceRequestDto,
} from '@ajeita/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/features/auth/AuthProvider';
import { useRealtimeConnected } from '@/features/realtime/RealtimeProvider';

const keys = {
  requests: ['requests'] as const,
  request: (id: string) => ['requests', id] as const,
  bookings: (as: 'client' | 'pro') => ['bookings', as] as const,
  booking: (id: string) => ['booking', id] as const,
  opportunities: ['opportunities'] as const,
  opportunity: (id: string) => ['opportunities', id] as const,
};

// Order data changes on the other side (proposals arrive, status moves): always revalidate on mount.
const live = { staleTime: 0 } as const;

export function useMyRequests() {
  const api = useApi();
  return useQuery({
    queryKey: keys.requests,
    queryFn: () => api.get<ServiceRequestDto[]>('/requests'),
    ...live,
  });
}

export function useRequest(id: string) {
  const api = useApi();
  const realtime = useRealtimeConnected();
  return useQuery({
    queryKey: keys.request(id),
    queryFn: () => api.get<ServiceRequestDto>(`/requests/${id}`),
    ...live,
    // Fallback while the realtime channel is down: poll while proposals can still arrive.
    refetchInterval: (q) => (!realtime && q.state.data?.status === 'OPEN' ? 5000 : false),
  });
}

export function useCreateRequest() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateServiceRequestInput) =>
      api.post<ServiceRequestDto>('/requests', input),
    onSuccess: (r) => {
      qc.setQueryData(keys.request(r.id), r);
      void qc.invalidateQueries({ queryKey: keys.requests });
    },
  });
}

export function useCancelRequest(id: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<ServiceRequestDto>(`/requests/${id}/cancel`),
    onSuccess: (r) => {
      qc.setQueryData(keys.request(id), r);
      void qc.invalidateQueries({ queryKey: keys.requests });
    },
  });
}

export function useAcceptProposal(requestId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (proposalId: string) =>
      api.post<{ bookingId: string }>(`/proposals/${proposalId}/accept`),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.request(requestId) });
      void qc.invalidateQueries({ queryKey: keys.requests });
      void qc.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export function useBookings(as: 'client' | 'pro') {
  const api = useApi();
  return useQuery({
    queryKey: keys.bookings(as),
    queryFn: () => api.get<BookingDto[]>(`/bookings?as=${as}`),
    ...live,
  });
}

export function useBooking(id: string) {
  const api = useApi();
  const realtime = useRealtimeConnected();
  return useQuery({
    queryKey: keys.booking(id),
    queryFn: () => api.get<BookingDto>(`/bookings/${id}`),
    ...live,
    // Fallback while the realtime channel is down: poll while the other side can move the job along.
    refetchInterval: (q) =>
      !realtime &&
      q.state.data &&
      (['CONFIRMED', 'EN_ROUTE', 'IN_PROGRESS'].includes(q.state.data.status) ||
        q.state.data.pendingPayment)
        ? 4000
        : false,
  });
}

export function useCreatePackageBooking() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePackageBookingInput) => api.post<BookingDto>('/bookings', input),
    onSuccess: (b) => {
      qc.setQueryData(keys.booking(b.id), b);
      void qc.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

type BookingCommand =
  | { kind: 'pay'; method: 'PIX' | 'CARD'; cardToken?: string }
  | { kind: 'status'; to: 'EN_ROUTE' | 'IN_PROGRESS' | 'AWAITING_CONFIRMATION' }
  | { kind: 'confirm' }
  | { kind: 'cancel' };

export function useBookingCommand(id: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (cmd: BookingCommand) => {
      switch (cmd.kind) {
        case 'pay':
          return api.post<BookingDto>(`/bookings/${id}/pay`, {
            method: cmd.method,
            ...(cmd.cardToken ? { cardToken: cmd.cardToken } : {}),
          });
        case 'status':
          return api.post<BookingDto>(`/bookings/${id}/status`, { to: cmd.to });
        case 'confirm':
          return api.post<BookingDto>(`/bookings/${id}/confirm`);
        case 'cancel':
          return api.post<BookingDto>(`/bookings/${id}/cancel`);
      }
    },
    onSuccess: (b) => {
      qc.setQueryData(keys.booking(id), b);
      void qc.invalidateQueries({ queryKey: ['bookings'] });
    },
    onError: () => void qc.invalidateQueries({ queryKey: keys.booking(id) }),
  });
}

export function useOpportunities() {
  const api = useApi();
  return useQuery({
    queryKey: keys.opportunities,
    queryFn: () => api.get<OpportunityDto[]>('/pro/opportunities'),
    ...live,
  });
}

export function useOpportunity(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: keys.opportunity(id),
    queryFn: () => api.get<OpportunityDto>(`/pro/opportunities/${id}`),
    ...live,
  });
}

export function useSendProposal(requestId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProposalInput) =>
      api.post<OpportunityDto>(`/pro/opportunities/${requestId}/proposals`, input),
    onSuccess: (o) => {
      qc.setQueryData(keys.opportunity(requestId), o);
      void qc.invalidateQueries({ queryKey: keys.opportunities });
    },
  });
}

export function useWithdrawProposal(requestId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (proposalId: string) => api.post(`/pro/proposals/${proposalId}/withdraw`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.opportunity(requestId) });
      void qc.invalidateQueries({ queryKey: keys.opportunities });
    },
  });
}
