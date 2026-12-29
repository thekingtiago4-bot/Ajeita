import { type BookingDto, type CreateChangeOrderInput } from '@ajeita/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/features/auth/AuthProvider';

export type StageCommand =
  | { kind: 'pay'; method: 'PIX' | 'CARD'; cardToken?: string; stageId?: string }
  | { kind: 'start' | 'deliver' | 'confirm'; stageId: string }
  | { kind: 'dispute'; stageId: string; reason: string }
  | { kind: 'check-in' | 'check-out' }
  | { kind: 'change'; input: CreateChangeOrderInput }
  | { kind: 'answer'; changeId: string; approve: boolean };

function route(c: StageCommand): { path: string; body?: unknown } {
  switch (c.kind) {
    case 'pay':
      return {
        path: 'stages/pay',
        body: { method: c.method, cardToken: c.cardToken, stageId: c.stageId },
      };
    case 'start':
    case 'deliver':
    case 'confirm':
      return { path: `stages/${c.stageId}/${c.kind}` };
    case 'dispute':
      return { path: `stages/${c.stageId}/dispute`, body: { reason: c.reason } };
    case 'check-in':
    case 'check-out':
      return { path: c.kind };
    case 'change':
      return { path: 'change-orders', body: c.input };
    case 'answer':
      return { path: `change-orders/${c.changeId}/answer`, body: { approve: c.approve } };
  }
}

/** Multi-day job commands (DEC-037); every answer is the updated booking. */
export function useStageCommand(bookingId: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (c: StageCommand) => {
      const r = route(c);
      return api.post<BookingDto>(`/bookings/${bookingId}/${r.path}`, r.body);
    },
    onSuccess: (b) => {
      qc.setQueryData(['booking', bookingId], b);
      void qc.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}
