import { type RecurringOccurrenceDto, type RecurringPlanDto } from '@ajeita/shared';
import { bookingStatusLabel } from '@/features/orders/labels';
import { type BadgeTone } from '@/ui/Badge';

export function planStatusLabel(status: RecurringPlanDto['status']): {
  label: string;
  tone: BadgeTone;
} {
  switch (status) {
    case 'ACTIVE':
      return { label: 'Ativo', tone: 'success' };
    case 'PAUSED':
      return { label: 'Pausado', tone: 'warning' };
    case 'CANCELLED':
      return { label: 'Encerrado', tone: 'neutral' };
  }
}

export function occurrenceLabel(
  o: RecurringOccurrenceDto,
  role: 'CLIENT' | 'PROFESSIONAL',
): { label: string; tone: BadgeTone } {
  switch (o.state) {
    case 'PLANNED':
      return { label: 'Será agendado', tone: 'neutral' };
    case 'SKIPPED':
      return { label: role === 'CLIENT' ? 'Você pulou' : 'Cliente pulou', tone: 'neutral' };
    case 'DECLINED':
      return {
        label: role === 'CLIENT' ? 'Profissional não pode' : 'Você recusou',
        tone: 'danger',
      };
    case 'UNAVAILABLE':
      return { label: 'Horário ocupado', tone: 'danger' };
    case 'BOOKED':
      return o.bookingStatus
        ? bookingStatusLabel(o.bookingStatus, role)
        : { label: 'Agendado', tone: 'brand' };
  }
}
