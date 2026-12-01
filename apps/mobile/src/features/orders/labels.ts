import { type BookingStatus, type RequestStatus } from '@ajeita/shared';
import { type BadgeTone } from '@/ui/Badge';

export function bookingStatusLabel(
  status: BookingStatus,
  role: 'CLIENT' | 'PROFESSIONAL',
): { label: string; tone: BadgeTone } {
  switch (status) {
    case 'PENDING_PAYMENT':
      return {
        label: role === 'CLIENT' ? 'Aguardando pagamento' : 'Aguardando pagamento do cliente',
        tone: 'warning',
      };
    case 'CONFIRMED':
      return { label: 'Confirmado', tone: 'brand' };
    case 'EN_ROUTE':
      return { label: 'A caminho', tone: 'info' };
    case 'IN_PROGRESS':
      return { label: 'Em andamento', tone: 'info' };
    case 'AWAITING_CONFIRMATION':
      return {
        label: role === 'CLIENT' ? 'Confirme a conclusão' : 'Aguardando o cliente confirmar',
        tone: 'warning',
      };
    case 'COMPLETED':
      return { label: 'Concluído', tone: 'success' };
    case 'DISPUTED':
      return { label: 'Em análise pelo suporte', tone: 'danger' };
    case 'RESOLVED':
      return { label: 'Resolvido', tone: 'neutral' };
    case 'CANCELLED':
      return { label: 'Cancelado', tone: 'neutral' };
    case 'EXPIRED':
      return { label: 'Expirado', tone: 'neutral' };
  }
}

export function requestStatusLabel(
  status: RequestStatus,
  proposals: number,
): { label: string; tone: BadgeTone } {
  switch (status) {
    case 'OPEN':
      return proposals > 0
        ? { label: `${proposals} ${proposals === 1 ? 'proposta' : 'propostas'}`, tone: 'brand' }
        : { label: 'Aguardando propostas', tone: 'warning' };
    case 'PROPOSALS_CLOSED':
      return { label: `${proposals} propostas — escolha uma`, tone: 'brand' };
    case 'BOOKED':
      return { label: 'Contratado', tone: 'success' };
    case 'EXPIRED':
      return { label: 'Expirado', tone: 'neutral' };
    case 'CANCELLED':
      return { label: 'Cancelado', tone: 'neutral' };
  }
}

/** Ordered milestones for the status timeline. */
export const TIMELINE: Array<{ status: BookingStatus; label: string }> = [
  { status: 'PENDING_PAYMENT', label: 'Pedido criado' },
  { status: 'CONFIRMED', label: 'Pagamento confirmado' },
  { status: 'EN_ROUTE', label: 'Profissional a caminho' },
  { status: 'IN_PROGRESS', label: 'Serviço em andamento' },
  { status: 'AWAITING_CONFIRMATION', label: 'Serviço finalizado' },
  { status: 'COMPLETED', label: 'Concluído' },
];
